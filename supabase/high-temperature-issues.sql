begin;

alter table public.dc_issues
  add column fault_kind text not null default 'manual',
  add column temperature_severity text,
  add constraint dc_issue_temperature_kind check (
    (fault_kind = 'manual' and temperature_severity is null)
    or (fault_kind = 'high_temperature' and temperature_severity is not null
        and temperature_severity in ('Warning', 'Critical'))
  );

drop index public.dc_one_active_issue;
create unique index dc_one_active_issue
  on public.dc_issues(group_id, item_id, fault_kind) where status <> 'Closed';

create function public.dc_record_high_temperature() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  inspection jsonb := new.payload::jsonb;
  item jsonb;
  answer jsonb;
  reading_text text;
  temperature numeric;
  reading_level text;
  remarks text;
  observation text;
  event_action text;
  ticket public.dc_issues;
  equipment_label text;
  serial_no text;
  stamp timestamptz := now();
begin
  if inspection->>'kind' is distinct from 'inspection' then return new; end if;

  -- The regular checklist trigger holds the submission/issue transaction lock.
  for item in select distinct on (x->>'id') x
    from jsonb_array_elements(coalesce(inspection->'items', '[]')) x
    where x->>'id' is not null order by x->>'id'
  loop
    answer := inspection->'answers'->(item->>'id');
    if jsonb_typeof(answer) is distinct from 'object' then continue; end if;
    answer := answer - 'temperatureIssue';
    inspection := jsonb_set(inspection, array['answers', item->>'id'], answer);
    if not coalesce((
      item->>'type' = 'temperature'
      or (item->>'reading' = 'true' and item->>'type' is distinct from 'humidity'
          and (coalesce(item->>'label', '') !~* '\mhum(idity)?\M'
               or item->>'label' ~* '\mtemp(erature)?\M'))
    ), false) then continue; end if;

    reading_text := trim(answer->>'temp');
    if reading_text is null or reading_text = '' then continue; end if;
    if reading_text !~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then
      raise exception 'Enter a finite temperature reading';
    end if;
    temperature := reading_text::numeric;
    reading_level := case when temperature > 27 then 'Critical' when temperature > 26 then 'Warning' end;
    select * into ticket from public.dc_issues
      where group_id = inspection->>'group' and item_id = item->>'id'
        and fault_kind = 'high_temperature' and status <> 'Closed' for update;
    if not found and reading_level is null then continue; end if;

    equipment_label := coalesce(nullif(item->>'label', ''), item->>'id');
    if nullif(item->>'section', '') is not null then
      equipment_label := equipment_label || ' (' || (item->>'section') || ')';
    end if;
    remarks := left(trim(coalesce(answer->>'temperatureNote', '')), 2000);
    observation := 'Temperature recorded at ' || temperature || ' °C'
      || case when reading_level is null then '; issue remains open for verification.' else '.' end
      || case when remarks = '' or reading_level is null then '' else ' ' || remarks end;
    if ticket.id is null then
      serial_no := nextval('public.dc_issue_serial')::text;
      insert into public.dc_issues (
        number, group_id, item_id, label, location, area, first_record, last_record,
        reported_at, last_seen, original_note, photos, fault_kind, temperature_severity
      ) values (
        to_char(stamp at time zone 'Asia/Riyadh', 'YYMMDD') || '-' || lpad(serial_no, greatest(3, length(serial_no)), '0'),
        inspection->>'group', item->>'id', equipment_label || ' — High Temperature ' || reading_level,
        coalesce(inspection->>'location', ''), coalesce(inspection->>'areaName', ''),
        new.id, new.id, stamp, stamp, observation, '[]', 'high_temperature', reading_level
      ) returning * into ticket;
      event_action := 'Reported';
    elsif reading_level = 'Critical' and ticket.temperature_severity = 'Warning' then
      update public.dc_issues set temperature_severity = 'Critical',
        label = equipment_label || ' — High Temperature Critical', last_record = new.id, last_seen = stamp
        where id = ticket.id returning * into ticket;
      event_action := 'Escalated to Critical';
    else
      update public.dc_issues set last_record = new.id, last_seen = stamp where id = ticket.id;
      event_action := 'Temperature observation';
    end if;

    insert into public.dc_issue_events values (
      gen_random_uuid(), ticket.id, event_action, new.created_by, coalesce(inspection->>'name', ''), stamp,
      jsonb_build_object('note', observation, 'temperature', temperature, 'level', reading_level,
        'severity', ticket.temperature_severity, 'status', ticket.status, 'ticketNumber', ticket.ticket_number,
        'shift', inspection->>'shift', 'shiftDate', inspection->>'date'), new.id
    );
    inspection := jsonb_set(inspection, array['answers', item->>'id', 'temperatureIssue'],
      jsonb_build_object('issueId', ticket.id, 'issueNumber', ticket.number, 'level', reading_level,
        'temperature', temperature, 'note', observation));
  end loop;
  new.payload := inspection::text;
  return new;
end $$;

revoke all on function public.dc_record_high_temperature() from public, anon, authenticated;
create trigger dc_zzz_high_temperature before insert on public.dc_checklist_records
  for each row execute function public.dc_record_high_temperature();


-- Keep the existing repair and verification workflow for both issue categories.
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
 if exists(select 1 from public.dc_issues where group_id=t.group_id and item_id=t.item_id and fault_kind=t.fault_kind and status<>'Closed') then raise exception 'Another active fault already exists for this item';end if;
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

-- Manual fault carry-forward and amendments only match manual issues.
create or replace function public.dc_ticket_inspection() returns trigger language plpgsql security definer set search_path='' as $$
declare v jsonb:=new.payload::jsonb;a record;t public.dc_issues;n bigint;stamp timestamptz:=now();answer jsonb;previous_note text;ticket_ref text;
begin
 if v->>'kind'='resolve' then raise exception 'Use the issue workflow to complete and verify repairs';end if;
 if v->>'kind'<>'inspection' then return new;end if;
 perform pg_advisory_xact_lock(7210241);
 if exists(select 1 from public.dc_issues where group_id=v->>'group' and fault_kind='manual' and status<>'Closed' and not(coalesce(v->'answers','{}') ? item_id)) then raise exception 'Complete all items with outstanding issues';end if;
 for a in select key,value from jsonb_each(v->'answers') loop
 if a.value->>'status'='FAULTY' and public.dc_clean_fault_note(a.value->>'note')='' then raise exception 'Fault remarks are required before submission';end if;
 ticket_ref:=nullif(trim(a.value->>'ticketNumber'),'');
 if length(coalesce(ticket_ref,''))>160 then raise exception 'Ticket Number must be 160 characters or fewer';end if;
 select * into t from public.dc_issues where group_id=v->>'group' and item_id=a.key and fault_kind='manual' and status<>'Closed' for update;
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

create or replace function public.dc_amend_inspection(p_record text,p_answers jsonb,p_date text,p_shift text,p_reason text,p_revision integer,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.dc_checklist_members;r public.dc_checklist_records;old jsonb;v jsonb;a record;prev jsonb;answer jsonb;photo text;ticket public.dc_issues;serial bigint;item jsonb;rev integer;event jsonb;labels jsonb:='[]';changed boolean:=false;field text;saved public.dc_inspection_amendments;
begin
 select * into m from public.dc_checklist_members where user_id=auth.uid();
 if not coalesce(m.active and m.role='admin',false) then raise exception 'Admin access required';end if;
 select * into saved from public.dc_inspection_amendments where id=p_request;
 if found then
 if saved.record_id<>p_record or saved.actor_id<>auth.uid() then raise exception 'Request reference already used';end if;
 return jsonb_build_object('record',saved.after_payload,'notificationId',p_request::text);end if;
 if length(trim(coalesce(p_reason,''))) not between 5 and 2000 then raise exception 'Enter a correction reason (5–2000 characters)';end if;
 if coalesce(p_date,'')!~'^\d{4}-\d{2}-\d{2}$' or p_date::date>(now() at time zone 'Asia/Riyadh')::date or coalesce(p_shift,'') not in ('1','2','3') then raise exception 'Choose a valid inspection date and shift';end if;
 perform pg_advisory_xact_lock(7210241);
 select * into r from public.dc_checklist_records where id=p_record for update;
 if not found or r.payload::jsonb->>'kind'<>'inspection' then raise exception 'Inspection not found';end if;
 old:=r.payload::jsonb;rev:=coalesce((old->>'revision')::integer,0);
 if p_revision is distinct from rev then raise exception 'Another admin modified this inspection. Reload before editing';end if;
 if jsonb_typeof(p_answers) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_answers))<>(select count(*) from jsonb_object_keys(old->'answers')) then raise exception 'Keep the submitted checklist items unchanged';end if;
 v:=old;
 for a in select key,value from jsonb_each(old->'answers') loop
 prev:=a.value;answer:=p_answers->a.key;
 if answer is null or jsonb_typeof(answer) is distinct from 'object' or coalesce(answer->>'status','') not in ('Normal','FAULTY','Not applicable') then raise exception 'Select a valid status for every submitted item';end if;
 if prev->>'status'='FAULTY' and answer->>'status'<>'FAULTY' then raise exception 'Recorded faults cannot be cleared by amendment. Use the issue repair and verification workflow';end if;
 if answer->>'status'='FAULTY' and nullif(trim(answer->>'note'),'') is null then raise exception 'Fault details are required';end if;
 if jsonb_typeof(coalesce(answer->'photos','[]'))<>'array' or jsonb_array_length(coalesce(answer->'photos','[]'))>3 then raise exception 'Choose up to 3 photos per item';end if;
 if not(coalesce(answer->'photos','[]') @> coalesce(prev->'photos','[]')) then raise exception 'Original evidence cannot be removed';end if;
 for photo in select jsonb_array_elements_text(coalesce(answer->'photos','[]')) loop
 if not(coalesce(prev->'photos','[]') ? photo) and not exists(select 1 from public.dc_inspection_photos where id::text=photo and user_id=auth.uid() and group_id=old->>'group' and item_id=a.key) then raise exception 'New photos must belong to this admin and checklist item';end if;
 end loop;
 if answer->>'status'='FAULTY' and prev->>'status'<>'FAULTY' and jsonb_array_length(coalesce(answer->'photos','[]'))=0 then raise exception 'New faults require a saved photo';end if;
 -- Only permit answer fields; original ticket references and record identity are immutable.
 answer:=jsonb_build_object('status',answer->>'status','note',coalesce(answer->>'note',''),'temp',coalesce(answer->>'temp',''),'humidity',coalesce(answer->>'humidity',''),'value',coalesce(answer->>'value',''),'photos',coalesce(answer->'photos','[]')) || (prev - array['status','note','temp','humidity','value','photos']);
 select x into item from jsonb_array_elements(coalesce(old->'items','[]')) x where x->>'id'=a.key limit 1;
 if item->>'type'='number' and nullif(answer->>'value','') is not null then perform (answer->>'value')::numeric;end if;
 if item->>'type'='date' and nullif(answer->>'value','') is not null then perform (answer->>'value')::date;end if;
 for field in select unnest(array['temp','humidity']) loop
 if nullif(answer->>field,'') is not null and (answer->>field)!~'^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then raise exception 'Enter a finite numeric reading';end if;
 end loop;
 if nullif(answer->>'temp','') is not null then perform (answer->>'temp')::numeric;end if;
 if nullif(answer->>'humidity','') is not null and ((answer->>'humidity')::numeric<0 or (answer->>'humidity')::numeric>100) then raise exception 'Humidity must be between 0 and 100';end if;
 if prev->>'status'<>'FAULTY' and answer->>'status'='FAULTY' then
 select * into ticket from public.dc_issues where group_id=old->>'group' and item_id=a.key and fault_kind='manual' and status<>'Closed' for update;
 if not found then
 serial:=nextval('public.dc_issue_serial');
 insert into public.dc_issues(number,group_id,item_id,label,location,area,first_record,last_record,reported_at,last_seen,original_note,photos)
 values(to_char(now() at time zone 'Asia/Riyadh','YYMMDD')||'-'||lpad(serial::text,greatest(3,length(serial::text)),'0'),old->>'group',a.key,coalesce((select x->>'label' from jsonb_array_elements(coalesce(old->'items','[]')) x where x->>'id'=a.key limit 1),a.key),coalesce(old->>'location',''),coalesce(old->>'areaName',old->>'area',''),r.id,r.id,now(),now(),answer->>'note',answer->'photos') returning * into ticket;
 end if;
 answer:=answer||jsonb_build_object('issueId',ticket.id,'issueNumber',ticket.number,'issueStatus',ticket.status,'note',concat_ws(' | ',answer->>'note','Issue: '||ticket.number));
 insert into public.dc_issue_events values(gen_random_uuid(),ticket.id,'Reported by inspection amendment',auth.uid(),coalesce(nullif(m.full_name,''),m.email),now(),jsonb_build_object('reason',p_reason,'note',answer->>'note'),r.id);
 end if;
 if exists(select 1 from unnest(array['status','note','temp','humidity','value','photos']) f where case when f='photos' then coalesce(prev->f,'[]') is distinct from coalesce(answer->f,'[]') else coalesce(prev->>f,'') is distinct from coalesce(answer->>f,'') end) then changed:=true;labels:=labels||jsonb_build_array(coalesce((select x->>'label' from jsonb_array_elements(coalesce(old->'items','[]')) x where x->>'id'=a.key limit 1),a.key));end if;
 v:=jsonb_set(v,array['answers',a.key],answer);
 end loop;
 v:=v||jsonb_build_object('date',p_date,'shift',p_shift);
 if not changed and p_date=old->>'date' and p_shift=old->>'shift' then raise exception 'No changes to save';end if;
 v:=v||jsonb_build_object('revision',rev+1,'amendedAt',now(),'amendedBy',coalesce(nullif(m.full_name,''),m.email),'amendmentReason',trim(p_reason));
 insert into public.dc_inspection_amendments values(p_request,r.id,rev+1,trim(p_reason),auth.uid(),coalesce(nullif(m.full_name,''),m.email),now(),old,v);
 update public.dc_checklist_records set payload=v::text where id=r.id;
 event:=jsonb_build_object('id',p_request::text,'kind','inspection_amendment','inspectionId',r.id,'revision',rev+1,'name',coalesce(nullif(m.full_name,''),m.email),'date',to_char(now() at time zone 'Asia/Riyadh','YYYY-MM-DD'),'createdAt',floor(extract(epoch from now())*1000),'area',coalesce(old->>'area',old->>'group'),'details',jsonb_build_object('reason',trim(p_reason),'revision',rev+1,'originalInspector',old->>'name','inspectionDate',p_date,'shift',p_shift,'changedItems',labels,'photos',coalesce((select jsonb_agg(distinct p) from jsonb_each(v->'answers') x cross join lateral jsonb_array_elements(coalesce(x.value->'photos','[]')) p),'[]')));
 insert into public.dc_checklist_records(id,created_at,payload,created_by) values(p_request::text,(event->>'createdAt')::bigint,event::text,auth.uid());
 return jsonb_build_object('record',v,'notificationId',p_request::text);
end $$;

commit;
