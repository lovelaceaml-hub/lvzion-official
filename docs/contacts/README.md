# Contacts

[Open Contacts](https://lvz.app/modules/contacts)

A private outreach notebook inside LV Zion Official. Since Anthony's 2026-10-24 decision every signed-in member, including Unassigned members, has a private workspace of their own contacts. Every query is limited to records the signed-in member owns: nobody else, including leaders and the owner, can read another member's contacts or notes. It is not a member directory and it sends no messages.

## What works

The Contacts screens and `20261218194500_contacts_ministry` were released on December 18. The dedicated Little Contacts operations were also applied, with Little still disabled.

- **Today** (calendar tab): this week's studies and calls, open people, the next steps planned for the next two weeks, and the people quiet for longer than your reminder, each with Call and Text buttons. **Log something** is pinned above the tab bar.
- **People** (people tab): search by name or phone digits on the server, filters (Open, New, Active, Paused, Closed, Archived, All, Shared with me, Quiet, Do not contact), pages of 100 with **Load more**, **Add contact**.
- **Studies** (More): every logged study and church visit, newest first, with course progress per person.
- **A person:** Call and Text open your own phone; after you come back the page asks **Just called? Log it**. Their next step, course bars (next lesson is the lowest not yet studied), counts, history (a wrong entry can be removed by its author or the owner, through the app's own sheet), notes, earlier steps and phone changes. Owner only: edit details (including phone, kept in history), share, stage, do not contact, archive, possible duplicates.
- **Log** in a few taps: Called, Texted, Studied, Met or Church, the outcome, and for a study the place, course and lessons (filled with the next lesson). The first entry moves a New person to Active.
- **Plan a next step:** a follow-up or a study (place, course, lessons). It shows in My Week; a planned study's book button there opens the study log for that person.
- **Share** with chosen members after a warning in the app's sheet; remove anyone at once. A shared member sees "Shared with you by" and only the actions in the privacy note below.
- **Quiet days reminder** (More): your own number, 1 to 60 days, starts at 7.
- **Do not contact** closes the record and blocks further logging and next steps; the app cannot clear it. Closed records can be archived; **Restore as closed** brings one back. There is no delete.
- **Study Rooms** (ct-d02; hidden until its database change is applied, see [HANDOFF](../HANDOFF.md#waiting-for-release)): when booking for Contact, a member may pick one of their own open contacts. Shared contacts are not offered. Only the booker sees the name on the booking, with a link here; room managers see "Private contact". If the contact is deleted the link goes with it.
- Our Group can link a Bible study student to one of the teacher's own contacts ("Open in Contacts"); the contact details stay here.
- iPhone Duo: from 640px the list stays on the left and the person opens on the right, in equal halves below 900px.

Not available: leader oversight, export, import from the old tracker (Anthony: start fresh), merge, note corrections, and any email, SMS, Signal or call sent by the app. Each needs its own approved privacy decision first.

## Bible study half (one app plan, building December 18, 2026)

Anthony's answers of December 18, 2026 ("1.no 2. yes several 3. yes to all 4. keep 5. set their own 6. yes") bring the Bible Study Contact Tracker's ministry half into Contacts, rebuilt here. Nothing is imported from the old tracker and its database is not counted. Status: live since December 18, 2026 (migration `20261218194500_contacts_ministry`). The old tracker (bible-study-contact-tracker.vercel.app) has been download-only since December 24, 2026 and links here.

- **Activity log:** Called (answered, no answer, they called), Texted (replied, no reply, they texted), Studied (in person or online, lessons, response 1 to 5), Met in person, Came to church, each with an optional note and time. A wrong entry is removed by its author or the owner; the removal is recorded and nothing is deleted. The first entry moves a New contact to Active.
- **Courses:** Elohim Academy (50), Staff of Moses (20), Preaching Academy (50), titles in `lib/contacts/courses.ts`. Progress is worked out from the logged studies; the next lesson is the lowest one not yet studied.
- **Planned studies:** a next step can be a study (mode, course and lessons), so it shows in My Week. Still one open next step per contact.
- **Quiet days:** days since the last logged contact, or since the day met, or since the record was made. Scheduling and stage changes do not count. Each member sets their own reminder (1 to 60 days, starts at 7).
- **Search and counts** cover every contact a member can see (name, or phone digits when the search is a number), in pages of 100.
- **Phone:** the owner can change or clear it; the earlier number is kept in the history.
- **Where and when met, who was with you:** plain text on the record; gives nobody access.

### Sharing (privacy note, sent to the coordinator before building, December 18, 2026)

1. Only the owner shares a contact, by picking named members who can use Contacts (several allowed, up to 20). Never automatic, never by group, never to leaders or the owner by role. A shared member cannot pass it on.
2. Before sharing the owner sees: "They will see the phone number, notes and everything logged." The owner sees who has it and can remove anyone at once.
3. A shared member sees everything on that one contact and the owner's name. They may log activity and notes, and schedule or finish a next step assigned to themselves. Every entry shows who wrote it.
4. Owner only: share, remove, edit details (name, phone, preferred way, where met), stage, do not contact, archive, possible duplicates.
5. On removal access ends at once, including My Week; an open next step assigned to them is cancelled ("share removed"). Do not contact stops all logging for everyone; archive makes the record read-only.
6. Notes written before a contact is shared become visible to the people it is shared with.
7. Nothing is sent to anyone. Little Assistant reads only the nameless agenda, never shared contacts, notes or phones.
8. The member picker returns only id and display name, for active members with a working sign-in, after two letters.
9. Every share and removal is an audited, versioned command.

Database: tables `phone_changes`, `courses`, `activities`, `activity_lessons`, `activity_removals`, `member_settings` (row level security forced, no browser grants), new columns on `records` (met_at, met_with, met_on) and `follow_ups` (kind, mode, course_key, lessons). Entry points: `contacts_list_r1`, `contacts_record_r1`, `contacts_today_r1`, `contacts_studies_r1`, `contacts_people_r1`, `contacts_settings_r1`, and the existing `contacts_command_r3` with new operations `log`, `remove-log`, `share`, `revoke`. API routes `/api/contacts/list|record|today|studies|people|settings`. The released r3 reads stay owner-only.

## Little Assistant (field list, plan item ct-p07, December 18, 2026)

Little is off until its migration and switch are released; this is what it may touch in Contacts once it is on (`lib/assistant/areas.ts`).

- **Agenda** uses `contacts_little_agenda_r1`. Each entry carries a follow-up ID, the title "Private Contacts activity", the Contacts link and `delivery_enabled=false`. Steps must be open, assigned to the member and on a contact they own.
- **Writes** use `contacts_little_command_r1` after the member's Yes. Little can add a person (`create`), add a note (`interact`), log a call, text, study, visit or church day (`log`), and plan, finish, move or cancel a next step (`schedule`, `complete`, `reschedule`, `cancel-followup`). Existing records must belong to the member. Finishing, moving or cancelling a step also requires that the step be assigned to them. When the agenda supplies no trusted target for a request, Little sends the member to Contacts.
- **Never:** `share`, `revoke`, `remove-log`, `edit`, `status`, `dnc`, `archive`, `restore`. These are refused before a proposal is made (test in `tests/assistant-areas.test.ts`).

If a save response is lost, `contacts_little_receipt_r1` takes the exact five arguments from the stored approval. It returns `true` for a committed match for that signed-in member, or `false` when the commit cannot be verified. The lookup performs no write.

Before activating Contacts in Little, check that all three RPCs grant execute to authenticated only. In a fictional rehearsal, verify the agenda fields above, a permitted owner action, refusal on shared and revoked contacts, refusal to change a collaborator’s step, and the exact receipt lookup after a committed action. Verify separately that regular Contacts and My Week still show the shared step to its assignee. The focused fixture is `tests/contacts-ministry-database.test.ts`.

## Access and switches

- The switch is the module status in the app (plan step ct-p01, December 18, 2026). The page and API run wherever the member system is configured (`contactsReleaseEnabled()` in `lib/server/contacts.ts`: production, an isolated preview database or the local stack, never production data on a preview); the database then requires the `contacts` module to be approved. The old production-only setting `LVZ_CONTACTS_OWNER_PILOT` is retired and ignored.
- Use access comes from the open-access rule (`app_private.module_allowed`). The original release on 2026-10-14 was owner-only with one explicit grant; migration `20261024170000_open_access_group_placement.sql` widened it to a private workspace per member.
- The database checks the verified session, the member and the record owner on every call. Do not bypass row level security or use a service key to make an error go away.

## How it is built

- Screen: `app/modules/contacts/page.tsx`, `components/contacts/live-workspace.tsx` (December 2026 look, shared frame).
- API: `app/api/contacts/[[...path]]/route.ts` → `lib/contacts/http-service.ts`; POST only, same origin, size-limited JSON, private no-store responses. Signed out returns 401, cross-origin 403.
- Database: migration `20261014224708_contacts_private_owner_pilot_v1.sql` (extended by `20261218194500_contacts_ministry.sql`, above) creates schema `contacts_private` (six tables, row level security enabled and forced, no browser table grants) and five authenticated RPCs. Changes carry an expected version and a request ID and are audited. The duplicate copy of this migration that used to sit beside this guide was removed on December 18, 2026; nothing read it.

## Checks

```sh
node --experimental-strip-types --test 'tests/contacts/*.test.ts' 'tests/contacts-*.test.ts'   # includes contacts-ministry-database (PGlite)
npm run build
```

Read-only hosted readback returns counts only. Never SELECT names, phones or notes for release evidence. Run these only against project `otecqlkqirncotytbfns`:

```sql
select count(*) as contacts_records from contacts_private.records;
select count(*) as contacts_grants
from app_private.module_access_grants g
join app_private.app_modules m on m.id=g.module_id
where m.module_key='contacts' and g.ended_at is null;
select count(*) as rls_and_force_rls_tables
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='contacts_private' and c.relkind='r'
  and c.relrowsecurity and c.relforcerowsecurity;
select count(*) as anonymous_callable_contacts_rpcs
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname like 'contacts_%'
  and has_function_privilege('anon',p.oid,'EXECUTE');
```

Counts alone do not prove there is no authorization gap; the private SQL tests and signed-in checks are still needed. Since 2026-10-24 ordinary use comes from the open-access rule, so the grant count shows explicit grants (managers and any older viewer grants), not who can use Contacts.

Release evidence from 2026-10-14 (owner-only launch, deployment `dpl_2qdE7XJTTJjvG2V6p8sXkQqTG6VZ`, and the R5 workspace, `dpl_35kWj2cAcYYNjHq2fhc5XpAcofrv`) is in Git history. Never yet verified: an owner or member saving and reloading a real contact on lvz.app, and a physical-phone check.

## Turning it off

Mark the `contacts` module draft in the app (no redeploy needed). Keep the tables, notes and audit history; never drop them as a rollback.
