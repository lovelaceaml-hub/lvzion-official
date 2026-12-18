# Contacts

[Open Contacts](https://lvz.app/modules/contacts)

A private outreach notebook inside LV Zion Official. Since Anthony's 2026-10-24 decision every signed-in member, including Unassigned members, has a private workspace of their own contacts. Every query is limited to records the signed-in member owns: nobody else, including leaders and the owner, can read another member's contacts or notes. It is not a member directory and it sends no messages.

## What works

- **Contacts** (dock): add a contact with a name, an optional phone and a preferred way to reach them (Text, Phone, Email or Not confirmed). Name and preferred method can be edited later; a saved phone cannot yet be changed. Filter by Open, Closed, Archived or All; New, Active and Paused are reached from Overview. Search checks only names already loaded; **Load next 100 contacts** loads more.
- **Private notes** on a contact are visible to their author only and cannot be rewritten.
- **Next step:** one active follow-up per contact. Schedule, mark done, reschedule or cancel; history is kept. Dates show in Las Vegas time.
- **Follow-ups** (dock) shows your assigned follow-ups. **More** holds Overview (counts of the loaded contacts) and Reload.
- **My Week** (Home, Week) lists your own follow-ups that are overdue or due that week, with the name, next step and a call button, and can mark one done. It reads `contacts_week_r1` (migration `20261216213000_my_week_cover`) with the same owner-only rule.
- **Do not contact** closes the record and blocks further follow-ups; the app cannot clear it. Closed records can be archived; **Restore as closed** brings one back without reopening outreach or clearing do-not-contact. There is no delete.
- **Possible duplicates** suggests similar records you own; nothing is merged automatically.
- Our Group can link a Bible study student to one of the teacher's own contacts ("Open in Contacts"); the contact details stay here.

Not available: sharing or reassigning contacts, leader oversight, export, import, merge, server-wide search, editing a saved phone, note corrections, and any email, SMS, Signal or call. Each needs its own approved privacy decision first.

## Access and switches

- The switch is the module status in the app (plan step ct-p01, December 18, 2026). The page and API run wherever the member system is configured (`contactsReleaseEnabled()` in `lib/server/contacts.ts`: production, an isolated preview database or the local stack, never production data on a preview); the database then requires the `contacts` module to be approved. The old production-only setting `LVZ_CONTACTS_OWNER_PILOT` is retired and ignored.
- Use access comes from the open-access rule (`app_private.module_allowed`). The original release on 2026-10-14 was owner-only with one explicit grant; migration `20261024170000_open_access_group_placement.sql` widened it to a private workspace per member.
- The database checks the verified session, the member and the record owner on every call. Do not bypass row level security or use a service key to make an error go away.

## How it is built

- Screen: `app/modules/contacts/page.tsx`, `components/contacts/live-workspace.tsx` (December 2026 look, shared frame).
- API: `app/api/contacts/[[...path]]/route.ts` → `lib/contacts/http-service.ts`; POST only, same origin, size-limited JSON, private no-store responses. Signed out returns 401, cross-origin 403.
- Database: migration `20261014224708_contacts_private_owner_pilot_v1.sql` creates schema `contacts_private` (six tables, row level security enabled and forced, no browser table grants) and five authenticated RPCs. Changes carry an expected version and a request ID and are audited. The duplicate copy of this migration that used to sit beside this guide was removed on December 18, 2026; nothing read it.

## Checks

```sh
node --experimental-strip-types --test tests/contacts-*.test.ts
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
