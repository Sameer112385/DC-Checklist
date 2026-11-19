-- Additive upgrade: existing inspection payloads and issue events remain unchanged.
begin;
alter table public.dc_issues add column if not exists ticket_number text;
alter table public.dc_issues drop constraint if exists dc_issues_status_check;
alter table public.dc_issues add constraint dc_issues_status_check check(status in ('Open','In progress','Awaiting verification','Closed','Reopened'));
create or replace function public.dc_clean_fault_note(v text) returns text language sql immutable set search_path='' as $$
 select trim(regexp_replace(regexp_replace(coalesce(v,''),'(^|[|])[[:space:]]*(Outstanding issue:|Issue:)[[:space:]]*[0-9]{6}-[0-9]+[^|]*','','gi'),'[[:space:]]+',' ','g'));
$$;
create or replace function public.dc_shift_date(p_shift text,p_at timestamptz default now()) returns text language plpgsql stable security invoker set search_path='' as $$
declare timing jsonb;local_time timestamp:=p_at at time zone 'Asia/Riyadh';d date:=local_time::date;
begin
 select x into timing from public.dc_company_settings s cross join lateral jsonb_array_elements(s.shift_schedule) x where s.id and x->>'id'=p_shift;
 if timing is null then raise exception 'Invalid shift';end if;
 if timing->>'end'<timing->>'start' and to_char(local_time,'HH24:MI')<timing->>'end' then d:=d-1;end if;
 return to_char(d,'YYYY-MM-DD');end $$;
create or replace function public.dc_validate_submission() returns trigger language plpgsql security definer set search_path='' as $$
declare v jsonb:=new.payload::jsonb;m public.dc_checklist_members;existing_id text;canonical_date text;
begin
 if v->>'kind'<>'inspection' then return new;end if;
 select * into m from public.dc_checklist_members where user_id=auth.uid();
 if not coalesce(m.active and m.role in ('admin','inspector') and (m.role='admin' or not m.password_change_required),false) or new.created_by is distinct from auth.uid() then raise exception 'Inspector or Admin membership required';end if;
 perform pg_advisory_xact_lock(7210241);
 canonical_date:=public.dc_shift_date(v->>'shift');
 if v->>'date' is distinct from canonical_date then raise exception 'Shift date changed. Refresh before submitting';end if;
 if nullif(v->>'group','') is null or jsonb_typeof(v->'answers') is distinct from 'object' then raise exception 'Invalid checklist';end if;
 select r.id into existing_id from public.dc_checklist_records r where r.payload::jsonb->>'kind'='inspection' and r.payload::jsonb->>'group'=v->>'group' and r.payload::jsonb->>'shift'=v->>'shift' and coalesce(r.payload::jsonb->>'shiftDate',r.payload::jsonb->>'date')=canonical_date and nullif(r.payload::jsonb->>'reinspectionOf','') is null order by r.created_at,r.id limit 1;
 if existing_id is not null then
 if v->>'reinspectionOf' is distinct from existing_id or length(trim(coalesce(v->>'reinspectionReason',''))) not between 5 and 2000 then raise exception 'Duplicate checklist submission. View the existing checklist or provide a re-inspection reason (5–2000 characters)' using detail=existing_id;end if;
 elsif nullif(v->>'reinspectionOf','') is not null then raise exception 'Original submission not found for re-inspection';end if;
 v:=v||jsonb_build_object('shiftDate',canonical_date,'checklistType',v->>'group','name',coalesce(nullif(m.full_name,''),m.email));
 new.payload:=v::text;return new;
end $$;
drop trigger if exists dc_aa_validate_submission on public.dc_checklist_records;
create trigger dc_aa_validate_submission before insert on public.dc_checklist_records for each row execute function public.dc_validate_submission();
create or replace function public.dc_ticket_inspection() returns trigger language plpgsql security definer set search_path='' as $$
declare v jsonb:=new.payload::jsonb;a record;t public.dc_issues;n bigint;stamp timestamptz:=now();answer jsonb;previous_note text;ticket_ref text;
begin
 if v->>'kind'='resolve' then raise exception 'Use the issue workflow to complete and verify repairs';end if;
 if v->>'kind'<>'inspection' then return new;end if;
 perform pg_advisory_xact_lock(7210241);
 if exists(select 1 from public.dc_issues where group_id=v->>'group' and status<>'Closed' and not(coalesce(v->'answers','{}') ? item_id)) then raise exception 'Complete all items with outstanding issues';end if;
 for a in select key,value from jsonb_each(v->'answers') loop
 if a.value->>'status'='FAULTY' and public.dc_clean_fault_note(a.value->>'note')='' then raise exception 'Fault remarks are required before submission';end if;
 ticket_ref:=nullif(trim(a.value->>'ticketNumber'),'');
 if length(coalesce(ticket_ref,''))>160 then raise exception 'Ticket Number must be 160 characters or fewer';end if;
 select * into t from public.dc_issues where group_id=v->>'group' and item_id=a.key and status<>'Closed' for update;
 if found then
 if a.value->>'status' is distinct from 'FAULTY' then raise exception 'Outstanding issue % must remain Faulty until verified and closed',t.number;end if;
 select details->>'note' into previous_note from public.dc_issue_events where issue_id=t.id and action in ('Reported','Checklist observation') order by at desc,id desc limit 1;
 if lower(public.dc_clean_fault_note(a.value->>'note'))=lower(public.dc_clean_fault_note(coalesce(previous_note,t.original_note))) then raise exception 'Fresh fault remarks describing the latest progress are required';end if;
 ticket_ref:=coalesce(ticket_ref,t.ticket_number);
 update public.dc_issues set ticket_number=ticket_ref where id=t.id;
 answer:=a.value||jsonb_build_object('issueId',t.id,'issueNumber',t.number,'issueStatus',t.status,'ticketNumber',ticket_ref);
 v:=jsonb_set(v,array['answers',a.key],answer);
 update public.dc_issues set last_record=new.id,last_seen=stamp where id=t.id;
 insert into public.dc_issue_events values(gen_random_uuid(),t.id,'Checklist observation',new.created_by,coalesce(v->>'name',''),stamp,jsonb_build_object('note',a.value->>'note','ticketNumber',ticket_ref,'status',t.status,'shift',v->>'shift','shiftDate',v->>'date','inspectionDate',v->>'date'),new.id);
 elsif a.value->>'status'='FAULTY' then
 n:=nextval('public.dc_issue_serial');
 insert into public.dc_issues(number,group_id,item_id,label,location,area,first_record,last_record,reported_at,last_seen,original_note,photos,ticket_number)
 values(to_char(stamp at time zone 'Asia/Riyadh','YYMMDD')||'-'||lpad(n::text,greatest(3,length(n::text)),'0'),v->>'group',a.key,coalesce((select x->>'label' from jsonb_array_elements(v->'items') x where x->>'id'=a.key limit 1),a.key),coalesce(v->>'location',''),coalesce(v->>'areaName',''),new.id,new.id,stamp,stamp,coalesce(a.value->>'note',''),coalesce(a.value->'photos','[]'),ticket_ref) returning * into t;
 v:=jsonb_set(v,array['answers',a.key],a.value||jsonb_build_object('issueId',t.id,'issueNumber',t.number,'issueStatus','Open','ticketNumber',ticket_ref));
 insert into public.dc_issue_events values(gen_random_uuid(),t.id,'Reported',new.created_by,coalesce(v->>'name',''),stamp,jsonb_build_object('note',a.value->>'note','ticketNumber',ticket_ref,'status',t.status,'shift',v->>'shift','shiftDate',v->>'date','inspectionDate',v->>'date'),new.id);
 end if;end loop;
 new.payload:=v::text;return new;
end $$;

create or replace function public.dc_issue_transition(p_issue uuid,p_action text,p_details jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.dc_checklist_members;t public.dc_issues;v jsonb;next_status text;photo text;record_id text:=p_request::text;previous public.dc_issue_events;
begin
 select * into m from public.dc_checklist_members where user_id=auth.uid();
 if not public.dc_issue_access() then raise exception 'Active checklist membership required';end if;
 perform pg_advisory_xact_lock(7210241);
 select * into previous from public.dc_issue_events where id=p_request;
 if found then
 if previous.issue_id<>p_issue or previous.actor_id<>auth.uid() or previous.action<>p_action then raise exception 'Request reference already used';end if;
 return jsonb_build_object('recordId',previous.record_id,'saved',true);end if;
 select * into t from public.dc_issues where id=p_issue for update;
 if not found then raise exception 'Issue not found';end if;
 if coalesce(p_details->>'shift','') not in ('1','2','3') then raise exception 'Choose the update shift';end if;
 if nullif(coalesce(nullif(trim(p_details->>'note'),''),nullif(trim(p_details->>'repair'),''),nullif(trim(p_details->>'verification'),'')),'') is null then raise exception 'Remarks are required for every progress update';end if;
 p_details:=p_details||jsonb_build_object('ticketNumber',coalesce(nullif(trim(p_details->>'ticketNumber'),''),t.ticket_number));
 if length(coalesce(p_details->>'ticketNumber',''))>160 then raise exception 'Ticket Number must be 160 characters or fewer';end if;
 if p_action in ('Complete repair','Verify and close') and nullif(trim(p_details->>'ticketNumber'),'') is null then raise exception 'Ticket Number is required before resolving or closing a fault';end if;
 if p_action='Update progress' and t.status<>'Closed' then next_status:=t.status;
 elsif p_action='Reopen' and t.status='Closed' then
 if exists(select 1 from public.dc_issues where group_id=t.group_id and item_id=t.item_id and status<>'Closed') then raise exception 'Another active fault already exists for this item';end if;
 next_status:='Reopened';
 elsif p_action='Start work' and t.status in ('Open','Reopened') then next_status:='In progress';
 elsif p_action='Complete repair' and t.status='In progress' then
 if nullif(trim(p_details->>'rootCause'),'') is null or nullif(trim(p_details->>'repair'),'') is null or jsonb_typeof(p_details->'photos') is distinct from 'array' or jsonb_array_length(p_details->'photos') not between 1 and 3 or coalesce(p_details->>'furtherAction','') not in ('Yes','No') then raise exception 'Complete root cause, repair details, follow-up choice and after-repair photos';end if;
 if p_details->>'furtherAction'='Yes' and (nullif(trim(p_details->>'followUp'),'') is null or nullif(trim(p_details->>'responsible'),'') is null or coalesce(p_details->>'due','')!~'^\d{4}-\d{2}-\d{2}$') then raise exception 'Add follow-up action, responsible person and target date';end if;
 for photo in select jsonb_array_elements_text(p_details->'photos') loop
 if not exists(select 1 from public.dc_inspection_photos where id::text=photo and user_id=auth.uid() and group_id=t.group_id and item_id=t.item_id) then raise exception 'Invalid repair photo';end if;end loop;
 next_status:='Awaiting verification';
 elsif p_action in ('Verify and close','Return for further work') and t.status='Awaiting verification' then
 if m.role not in ('admin','supervisor') then raise exception 'Supervisor or Admin verification required';end if;
 if nullif(trim(p_details->>'verification'),'') is null then raise exception 'Add verification comments';end if;
 next_status:=case when p_action='Verify and close' then 'Closed' else 'In progress' end;
 else raise exception 'Issue status changed. Refresh and try again';end if;
 
 p_details:=p_details||jsonb_build_object('completedBy',coalesce(nullif(m.full_name,''),m.email),'dateTime',now(),'shiftDate',public.dc_shift_date(p_details->>'shift'),'status',next_status);
 v:=jsonb_build_object('id',record_id,'kind','issue_event','issueId',t.id,'issueNumber',t.number,'action',p_action,'status',next_status,'group',t.group_id,'item',t.item_id,'label',t.label,'area',concat_ws(' · ',t.location,t.area),'originalFault',t.original_note,'originalInspection',t.first_record,'name',coalesce(nullif(m.full_name,''),m.email),'date',to_char(now() at time zone 'Asia/Riyadh','YYYY-MM-DD'),'createdAt',floor(extract(epoch from now())*1000),'details',p_details);
 insert into public.dc_checklist_records(id,created_at,payload,created_by) values(record_id,(v->>'createdAt')::bigint,v::text,auth.uid());
 insert into public.dc_issue_events values(p_request,t.id,p_action,auth.uid(),v->>'name',now(),p_details,record_id);
 update public.dc_issues set status=next_status,ticket_number=p_details->>'ticketNumber',closed_at=case when next_status='Closed' then now() else null end where id=t.id;
 return jsonb_build_object('recordId',record_id,'saved',true);
end $$;
revoke all on function public.dc_issue_transition(uuid,text,jsonb,uuid) from public,anon;
grant execute on function public.dc_issue_transition(uuid,text,jsonb,uuid) to authenticated;
revoke all on function public.dc_ticket_inspection() from public,anon,authenticated;

create or replace function public.dc_submit_inspection(p_payload jsonb,p_request uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.dc_checklist_records;existing public.dc_checklist_records;v jsonb;
begin
 if not public.dc_issue_access() or p_payload->>'kind' is distinct from 'inspection' then raise exception 'Active checklist membership required';end if;
 perform pg_advisory_xact_lock(7210241);
 select * into saved from public.dc_checklist_records where id=p_request::text;
 if found then
 if saved.created_by is distinct from auth.uid() or saved.payload::jsonb->>'kind'<>'inspection' or saved.payload::jsonb->>'group' is distinct from p_payload->>'group' or saved.payload::jsonb->>'shift' is distinct from p_payload->>'shift' then raise exception 'Request reference already used';end if;
 return jsonb_build_object('record',saved.payload::jsonb,'replayed',true);end if;
 select * into existing from public.dc_checklist_records r where r.payload::jsonb->>'kind'='inspection' and r.payload::jsonb->>'group'=p_payload->>'group' and r.payload::jsonb->>'shift'=p_payload->>'shift' and coalesce(r.payload::jsonb->>'shiftDate',r.payload::jsonb->>'date')=p_payload->>'date' and nullif(r.payload::jsonb->>'reinspectionOf','') is null order by r.created_at,r.id limit 1;
 if found and (p_payload->>'reinspectionOf' is distinct from existing.id or length(trim(coalesce(p_payload->>'reinspectionReason',''))) not between 5 and 2000) then return jsonb_build_object('duplicate',true,'existingId',existing.id);end if;
 v:=p_payload||jsonb_build_object('id',p_request::text,'createdAt',floor(extract(epoch from clock_timestamp())*1000));
 insert into public.dc_checklist_records(id,created_at,payload,created_by) values(p_request::text,(v->>'createdAt')::bigint,v::text,auth.uid()) returning * into saved;
 return jsonb_build_object('record',saved.payload::jsonb,'replayed',false);
end $$;
revoke all on function public.dc_validate_submission(),public.dc_ticket_inspection() from public,anon,authenticated;
revoke all on function public.dc_submit_inspection(jsonb,uuid),public.dc_shift_date(text,timestamptz),public.dc_clean_fault_note(text) from public,anon;
grant execute on function public.dc_submit_inspection(jsonb,uuid),public.dc_shift_date(text,timestamptz),public.dc_clean_fault_note(text) to authenticated;
commit;
