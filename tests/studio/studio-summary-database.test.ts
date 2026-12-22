import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import type {StudioSummary} from '../../lib/server/studio-summary';

const owner = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const member = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const ownerSession = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const memberSession = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';

test('Studio returns only owner aggregates after the database verifies current authorization', async t => {
 const db = new PGlite();
 try {
  const migrations = (await readdir('supabase/migrations')).filter(file =>
   file.endsWith('.sql') && !/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/.test(file)
  ).sort();
  for (const path of ['supabase/tests/bootstrap.sql', ...migrations.map(file => 'supabase/migrations/' + file)]) {
   try {
    await db.exec(await readFile(path, 'utf8'));
   } catch (error) {
    throw new Error(path, {cause: error});
   }
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   values ('${owner}','owner@example.invalid',now()), ('${member}','member@example.invalid',now());
   insert into auth.sessions(id,user_id) values ('${ownerSession}','${owner}'), ('${memberSession}','${member}');
   update app_private.enrollment_settings
   set enabled=true,allowed_email_domains=array['example.invalid'],owner_email='owner@example.invalid';
  `);

  const as = async (role: 'authenticated' | 'anon' | 'service_role', user = '', session = '') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [
    user, JSON.stringify({session_id: session, user_metadata: {role: 'technical_admin'}}),
   ]);
   await db.exec('set role ' + role);
  };
  const read = async () => (await db.query<{summary: StudioSummary}>(
   'select public.studio_owner_summary() as summary'
  )).rows[0].summary;
  const readJobs = async () => (await db.query<Record<string, unknown>>(
   'select * from public.studio_owner_job_health()'
  )).rows;
  const denied = async () => {
   await assert.rejects(read, {code: '42501'});
   await assert.rejects(readJobs, {code: '42501'});
  };

  await t.test('anonymous, server role and ordinary signed-in members cannot read', async () => {
   await as('anon');
   await denied();
   await as('service_role', owner, ownerSession);
   await denied();
   await as('authenticated', member, memberSession);
   await db.query("select public.complete_self_service_enrollment('Ordinary Example')");
   await denied();
  });

  await t.test('owner gets real database totals and no fabricated missing records', async () => {
   await as('authenticated', owner, ownerSession);
   await db.query("select public.complete_self_service_enrollment('Owner Example')");
   const empty = await read();
   assert.deepEqual(empty.members, {active: 0, withSignIn: 0});
   assert.deepEqual(empty.worshipDuty, {unfilledAssignments: 0, pendingMatches: 0});
   assert.deepEqual(empty.studyRooms, {nextBookingDate: null, upcomingBookings: 0});
   assert.deepEqual(empty.workMission, []);
   assert.deepEqual(empty.mothersLove, {held: 0, published: 0});
   assert.deepEqual(empty.talk, {openReports: 0});
   assert.deepEqual(empty.mediaTeam, {tasksInReview: 0});
   assert.deepEqual(empty.concert, {activeEvents: 0, nextEventDate: null});
   assert.ok(empty.modules.length > 0);
   for (const module of empty.modules) assert.deepEqual(Object.keys(module).sort(), ['name', 'status']);

   await db.exec(`
    reset role;
    insert into app_private.onboarding_matches(source,source_name,name_key,created_by)
    select 'worship-duty','Private Match Example','private match example',member_id
    from app_private.account_links where auth_user_id='${owner}';
    insert into app_private.ml_recognitions(submitted_name,recipient,message,status)
    values ('Private Sender Example','Private Recipient Example','Private Message Example','held');
    insert into mpg_private.series(module_id,name,enabled,team_key,meeting_secret_id,meeting_set_at)
    select id,'Private Series Example',true,'brothers',gen_random_uuid(),now()
    from app_private.app_modules where module_key='work-mission-prayer';
    set role authenticated;
   `);
   const populated = await read();
   assert.deepEqual(populated.matching, {confirmed: 0, open: 1, exceptions: 0, skipped: 0});
   assert.deepEqual(populated.mothersLove, {held: 1, published: 0});
   assert.deepEqual(populated.workMission, [{
    team: 'brothers', enabled: true, nextGatheringDate: null, upcomingGatherings: 0,
    seriesLinkConfigured: true, readyLeaders: 0,
   }]);
   assert.doesNotMatch(JSON.stringify(populated), /Private (?:Match|Sender|Recipient|Message|Series)|example\.invalid|[a-f0-9]{8}-[a-f0-9]{4}-/i);
  });

  await t.test('job health exposes receipt state and counts without changing table access', async () => {
   const missing = {started_at: null, finished_at: null, outcome: null,
    completed: null, failed: null, waiting: null, last_success_at: null, stale: false};
   assert.deepEqual(await readJobs(), [
    {job: 'talk-maintenance', ...missing}, {job: 'concert-outreach', ...missing},
   ]);
   await assert.rejects(db.query('select * from app_private.platform_cron_receipts'), {code: '42501'});

   await db.exec(`
    reset role;
    set role service_role;
    select public.lvz_cron_receipt_record('talk-maintenance', now()-interval '2 days', 'succeeded', 4, null, 0);
    select public.lvz_cron_receipt_record('talk-maintenance', now()-interval '27 hours', 'partial', 0, null, 2);
    select public.lvz_cron_receipt_record('concert-outreach', now()-interval '25 hours', 'failed', null, 1, null);
    reset role;
    set role authenticated;
   `);
   const [talk, concert] = await readJobs();
   assert.deepEqual(talk, {
    job: 'talk-maintenance', started_at: talk.started_at, finished_at: talk.finished_at,
    outcome: 'partial', completed: 0, failed: null, waiting: 2,
    last_success_at: talk.last_success_at, stale: true,
   });
   assert.ok(talk.started_at instanceof Date && talk.finished_at instanceof Date && talk.last_success_at instanceof Date);
   assert.ok(talk.last_success_at < talk.started_at && talk.finished_at > talk.started_at);
   assert.deepEqual(concert, {
    job: 'concert-outreach', started_at: concert.started_at, finished_at: concert.finished_at,
    outcome: 'failed', completed: null, failed: 1, waiting: null, last_success_at: null, stale: false,
   });
  });

  await t.test('upcoming vacancies exclude held and confirmed assignments', async () => {
   await db.exec(`
    reset role;
    update app_private.worship_duties set active=false where id<>'opening_prayer';
    insert into app_private.app_modules(module_key,display_name,short_name,route_path,status,approved_at)
    values ('worship-duty','Worship Duty','Duty','/modules/worship-duty','approved',now())
    on conflict (module_key) do update set status='approved',approved_at=now();
    insert into public.departments(name) values ('Fictional Worship');
    update app_private.worship_departments set department_id=(select id from public.departments where name='Fictional Worship')
    where department_key='Worship';
    insert into public.age_categories(name) values ('Fictional Studio age category');
    insert into public.church_groups(name,age_category_id)
    select 'Fictional Studio group',id from public.age_categories where name='Fictional Studio age category';
    insert into public.church_units(name,group_id)
    select 'Fictional Studio unit',id from public.church_groups where name='Fictional Studio group';
    insert into public.member_placements(member_id,group_id,unit_id,started_at)
    select a.member_id,u.group_id,u.id,now()-interval '1 day'
    from app_private.account_links a cross join public.church_units u
    where a.auth_user_id='${member}' and u.name='Fictional Studio unit';
    update public.members m set status='active'
    from app_private.account_links a where a.member_id=m.id and a.auth_user_id='${member}';
    insert into public.department_memberships(member_id,department_id,started_at)
    select a.member_id,w.department_id,now()-interval '1 day'
    from app_private.account_links a cross join app_private.worship_departments w
    where a.auth_user_id='${member}' and w.department_key='Worship';
    insert into app_private.worship_qualifications(member_id,duty_id)
    select member_id,'opening_prayer' from app_private.account_links where auth_user_id='${member}';
    insert into app_private.worship_services(worship_type,period,begins_at,ends_at,status)
    values ('Vacant Service','Morning',now()+interval '1 day',now()+interval '25 hours','draft'),
     ('Held Service','Morning',now()+interval '2 days',now()+interval '49 hours','published'),
     ('Assigned Service','Morning',now()+interval '3 days',now()+interval '73 hours','published'),
     ('Cancelled Service','Morning',now()+interval '4 days',now()+interval '97 hours','cancelled'),
     ('Past Service','Morning',now()-interval '1 day',now()-interval '23 hours','published');
    insert into app_private.worship_assignments(service_id,duty_id,legacy_held)
    select id,'opening_prayer',true from app_private.worship_services where worship_type in ('Held Service','Past Service');
    insert into app_private.worship_assignments(service_id,duty_id,member_id)
    select s.id,'opening_prayer',a.member_id from app_private.worship_services s cross join app_private.account_links a
    where s.worship_type='Assigned Service' and a.auth_user_id='${member}';
    set role authenticated;
   `);
   assert.deepEqual((await read()).worshipDuty, {unfilledAssignments: 1, pendingMatches: 1});
   await db.exec(`
    reset role;
    insert into app_private.worship_assignments(service_id,duty_id)
    select id,'opening_prayer' from app_private.worship_services where worship_type='Vacant Service';
    set role authenticated;
   `);
   assert.deepEqual((await read()).worshipDuty, {unfilledAssignments: 1, pendingMatches: 1});
  });

  await t.test('mismatched, expired and disabled owner sessions fail closed', async () => {
   await as('authenticated', owner, memberSession);
   await denied();
   await db.exec(`reset role; update auth.sessions set not_after=now()-interval '1 minute' where id='${ownerSession}'`);
   await as('authenticated', owner, ownerSession);
   await denied();
   await db.exec(`
    reset role;
    update auth.sessions set not_after=null where id='${ownerSession}';
    update app_private.account_links set technical_enabled=false where auth_user_id='${owner}';
    set role authenticated;
   `);
   await denied();

  });
 } finally {
  await db.close();
 }
});
