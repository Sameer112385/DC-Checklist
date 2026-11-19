-- Run against a database with high-temperature-issues.sql applied, using an
-- isolated test sequence when running against a shared database.
begin;
do $$
declare
  actor uuid;
  group_key text := '__temperature_test_' || gen_random_uuid();
  original uuid := gen_random_uuid();
  payload jsonb;
  submitted jsonb;
  temperature_issue uuid;
  manual_issue uuid := gen_random_uuid();
  photo uuid := gen_random_uuid();
  reading text;
begin
  select user_id into strict actor from public.dc_checklist_members
    where active and role = 'admin' limit 1;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  payload := jsonb_build_object(
    'kind','inspection','group',group_key,'shift','1','date',public.dc_shift_date('1'),
    'location','QA','areaName','QA',
    'items','[{"id":"cool","label":"CRAC","reading":true},{"id":"humidity","label":"Cloud DC Hum.","reading":true,"humidity":true},{"id":"other","label":"Cleaning","reading":false}]'::jsonb,
    'answers','{"cool":{"status":"Normal","temp":"26"},"humidity":{"status":"Normal","temp":"45"},"other":{"status":"Normal","temp":"35"}}'::jsonb);
  submitted := public.dc_submit_inspection(payload, original);
  assert submitted->'record' is not null;
  assert not exists (select 1 from public.dc_issues where group_id=group_key),
    '26°C, legacy humidity and non-temperature fields must not trigger issues';

  payload := payload || jsonb_build_object('reinspectionOf',original,'reinspectionReason','QA temperature workflow');
  payload := jsonb_set(payload,'{answers,cool,temp}','"27"');
  payload := jsonb_set(payload,'{answers,cool,temperatureNote}','"Check airflow"');
  submitted := public.dc_submit_inspection(payload, gen_random_uuid());
  temperature_issue := (submitted->'record'->'answers'->'cool'->'temperatureIssue'->>'issueId')::uuid;
  assert temperature_issue is not null;
  assert (select temperature_severity='Warning' and original_note like '%Check airflow%' from public.dc_issues where id=temperature_issue);
  assert submitted->'record'->'answers'->'cool'->>'status'='Normal';

  insert into public.dc_inspection_photos(id,user_id,group_id,item_id,config_id,file_path,web_url,mime_type,bytes)
    select photo,actor,group_key,'cool',config_id,file_path,web_url,mime_type,bytes
    from public.dc_inspection_photos limit 1;
  assert found,'Photo metadata fixture required';
  insert into public.dc_issues(id,number,group_id,item_id,label,location,area,first_record,last_record,
    reported_at,last_seen,original_note,photos)
    values(manual_issue,'QA-'||manual_issue,group_key,'cool','CRAC','QA','QA',original::text,original::text,
      now(),now(),'Manual fault',jsonb_build_array(photo::text));

  perform public.dc_issue_transition(temperature_issue,'Update progress',
    '{"shift":"1","note":"Investigating","ticketNumber":"QA-TEMP"}',gen_random_uuid());
  foreach reading in array array['27.1','26.1','24'] loop
    payload := jsonb_set(payload,'{answers,cool}',
      jsonb_build_object('status','FAULTY','temp',reading,'note','Manual observation '||reading,
        'photos',jsonb_build_array(photo::text)));
    submitted := public.dc_submit_inspection(payload, gen_random_uuid());
    assert submitted->'record'->'answers'->'cool'->>'issueId'=manual_issue::text;
    assert submitted->'record'->'answers'->'cool'->'temperatureIssue'->>'issueId'=temperature_issue::text;
    assert (select temperature_severity='Critical' and status='Open' and ticket_number='QA-TEMP'
      from public.dc_issues where id=temperature_issue);
  end loop;
  assert (select count(*)=2 from public.dc_issues where group_id=group_key);
  assert (select count(*)=1 from public.dc_issue_events where issue_id=temperature_issue and action='Escalated to Critical');
  assert (select count(*)=5 from public.dc_issue_events where issue_id=temperature_issue);
end $$;
rollback;
