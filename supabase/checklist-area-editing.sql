create table if not exists public.dc_builtin_area_names (
  id text primary key check (id in ('0','1','2','3','4','5')),
  site text not null check (length(trim(site)) between 1 and 120),
  name text not null check (length(trim(name)) between 1 and 120)
);
create unique index if not exists dc_builtin_area_names_unique
  on public.dc_builtin_area_names(lower(trim(site)), lower(trim(name)));
insert into public.dc_builtin_area_names(id, site, name) values
  ('0','SAMA','SAMA Data Center'),
  ('1','DC Building','Basement'),
  ('2','DC Building','Ground Floor'),
  ('3','DC Building','Parking'),
  ('4','DC Building','Roof'),
  ('5','DC Building','SF DataCenter')
on conflict (id) do nothing;
alter table public.dc_builtin_area_names enable row level security;
revoke all on public.dc_builtin_area_names from public, anon, authenticated;
grant select, insert on public.dc_builtin_area_names to authenticated;
grant update (site, name) on public.dc_builtin_area_names to authenticated;
grant update (site, name) on public.dc_checklist_areas to authenticated;

create policy dc_builtin_area_read on public.dc_builtin_area_names for select to authenticated
  using (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active));
create policy dc_builtin_area_insert on public.dc_builtin_area_names for insert to authenticated
  with check (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active and m.role='admin'));
create policy dc_builtin_area_update on public.dc_builtin_area_names for update to authenticated
  using (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active and m.role='admin'))
  with check (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active and m.role='admin'));
create policy dc_custom_area_update on public.dc_checklist_areas for update to authenticated
  using (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active and m.role='admin'))
  with check (exists (select 1 from public.dc_checklist_members m where m.user_id=(select auth.uid()) and m.active and m.role='admin'));

create function public.dc_check_area_name_conflict() returns trigger language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(7210242);
  if exists (
    select 1 from public.dc_builtin_area_names a
    where (TG_TABLE_NAME <> 'dc_builtin_area_names' or a.id <> new.id)
      and lower(trim(a.site))=lower(trim(new.site)) and lower(trim(a.name))=lower(trim(new.name))
    union all
    select 1 from public.dc_checklist_areas a
    where (TG_TABLE_NAME <> 'dc_checklist_areas' or a.id <> new.id)
      and lower(trim(a.site))=lower(trim(new.site)) and lower(trim(a.name))=lower(trim(new.name))
  ) then
    raise unique_violation using message='This area already exists at this location.';
  end if;
  return new;
end $$;

create trigger dc_builtin_area_name_conflict before insert or update of site, name on public.dc_builtin_area_names
  for each row execute function public.dc_check_area_name_conflict();
create trigger dc_custom_area_name_conflict before insert or update of site, name on public.dc_checklist_areas
  for each row execute function public.dc_check_area_name_conflict();
