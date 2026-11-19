begin;
create or replace function public.dc_guard_submission_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare v jsonb:=new.payload::jsonb;old_v jsonb:=old.payload::jsonb;parent jsonb;
begin
 if v->>'kind'<>'inspection' or (v->>'group',v->>'date',v->>'shift') is not distinct from (old_v->>'group',old_v->>'date',old_v->>'shift') then return new;end if;
 perform pg_advisory_xact_lock(7210241);
 if nullif(v->>'reinspectionOf','') is not null then
 select payload::jsonb into parent from public.dc_checklist_records where id=v->>'reinspectionOf';
 if parent is null or (v->>'group',v->>'date',v->>'shift') is distinct from (parent->>'group',parent->>'date',parent->>'shift') then raise exception 'Re-inspections must retain the original checklist and shift date';end if;
 elsif exists(select 1 from public.dc_checklist_records r where r.id<>new.id and r.payload::jsonb->>'kind'='inspection' and nullif(r.payload::jsonb->>'reinspectionOf','') is null and (r.payload::jsonb->>'group',r.payload::jsonb->>'date',r.payload::jsonb->>'shift')=(v->>'group',v->>'date',v->>'shift')) then raise exception 'A normal checklist already exists for this shift date. Keep the original submission or create a reasoned re-inspection';end if;
 if exists(select 1 from public.dc_checklist_records r where r.payload::jsonb->>'reinspectionOf'=new.id) then raise exception 'This checklist has linked re-inspections. Keep its original shift date';end if;
 new.payload:=(v||jsonb_build_object('shiftDate',v->>'date'))::text;return new;
end $$;
drop trigger if exists dc_aa_guard_submission_identity on public.dc_checklist_records;
create trigger dc_aa_guard_submission_identity before update on public.dc_checklist_records for each row execute function public.dc_guard_submission_identity();
revoke all on function public.dc_guard_submission_identity() from public,anon,authenticated;
commit;
