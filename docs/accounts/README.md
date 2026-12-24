# Accounts and the onboarding drive

Phase 0 of the one app plan ([plan](../plans/ONE-CHURCH-APP.md); plan page tab "Accounts and members"). Every member gets one lvz.app account before any old app switches over. Built and released December 18, 2026 (see the status at the end).

## What changed

- **Sign-in no longer runs a Concert step.** Linking a concert ticket someone registered with the member's email now happens when the member opens the Concert app (`linkConcertRegistration` in `lib/concert/routes.ts`), best effort as before.
- **The shared sign-in page has no Concert link or Concert styles.** Signing in for the Concert app (`/sign-in?continue=concert`) goes to Concert's own page, `/concert/sign-in`, which keeps the Concert look and the "Set up a concert registration account" link.
- **Leader forms never make a change twice.** Tapping again after a dropped connection resends the same request (onboarding panel forms).
- **Smaller avatar lookup.** The header reads only the member's initials (`member_initials()`), falling back to the old workspace read until the migration is applied.
- **The owner keeps at least one administrator appointment.** A database guard refuses ending or removing the owner's last member administrator, technical administrator or department administrator appointment, so owner-everywhere access is not lost by mistake.
- **Invitation email wording** no longer promises the link works for the full 24 hours.

Anthony's choices that this follows (plan page, 2026-12-17): minimum password stays 6 (ac-d01); the match list is verified by all group leaders (ac-d04). The lobby QR opens First time here (ac-d03, replaced by his December 23 answer).

## First sign-in

Live since December 23, 2026 21:41 UTC (see [Status](#status)). Anthony that day: "If no email, just have it match suggested when they sign up. Everyone with email should have account. They can set password when they login for the first time."

**One start for everyone.** `/sign-up` is titled **First time here?** and asks for first name, last name and email. No password is asked before the email is proven. The app emails a link that works once, on any phone or computer. Opening it leads to **Choose your password**, and saving opens the app. `/request-access` and the printed lobby card lead to the same page.

- **An email that already has a login** (including one prepared in advance) gets a link to that login, whatever name was typed.
- **Any other email** starts a new Unassigned profile once its link is opened.
- The answer on screen is the same in both cases, so nobody learns whether an email is on file.
- **An email saved on a member record that has no login** is never linked by itself. The person is asked to see their group leader, who connects it.
- Choosing a password signs out every other browser and keeps the one holding the link signed in.

**Prepared logins.** `scripts/member-login-sql.mjs` turns a private list of member ids and proven emails into one all-or-nothing database change: a login with no password, unconfirmed, with nothing emailed. It refuses a member or an email that already has a login, and it audits each account as `account.prepared`. Its undo removes only logins nobody has used. Keep the list and the SQL out of Git. When a prepared or signed-up member first opened their link is `email_confirmed_at` in Auth; `last_sign_in_at` later than that means they came back.

**Suggested match (Manage › Placement).** For each new sign-up, pastoral staff, member administrators and the owner see the email used, any Concert RSVP made with that email and the records that may be the same person, with the reason (same name, very close name, first name only on file, same first name). Records that lead people or manage something in the app carry a **Has a role** tag, and sign-ups that may be a leader come first. **Same person** joins the sign-up to that record through the ordinary merge, so it is audited and can be undone in **Duplicates**. The person signs in once more and opens their own record. A suggestion never joins anyone by itself. If the record already has a sign-in ready under another email, the reviewer is told that using it is the right way, and has to confirm an in-person check before replacing it. Only the owner can connect a login to one of those records, also after that check. If nobody fits, choose from the roster, or place the person as new.

**Busy networks.** Links and passwords have separate limits, and a correct password no longer counts toward the limit, so a full church can sign in on one Wi-Fi. Someone over a limit is told to wait 15 minutes or switch to their phone's own data.

**The sign-in service's own limits.** Supabase Auth counts opening a link, saving a password and signing in per server address of ours, not per person. The defaults allow 30 at once and then about 6 a minute for links and passwords saved, and 30 a minute for sign-ins. Our servers use many addresses, so a crowd is spread out. If the limit is still reached, the page says many people are signing in and to try again in a minute, and the link keeps working. Its limit of 30 emails an hour does not apply: the app sends every link itself, and Auth only prepares it.

**Daily email limit.** The mail plan sends 100 emails a day. One address gets at most 5 links in 15 minutes and 8 a day, and addresses with no login share 40 a day, so nobody can use up the emails that members need. Requests that are refused do not count. When the mail service refuses an email, or the 40 are used up, the page tells everyone that email is having trouble and to try again tomorrow if no link arrives, so it says nothing about any address. It is recorded as `account.mail_refused` in the audit log (at most once an hour) and in the server log.

Requests submitted before this change stay in **Manage › Access**. A reviewer verifies the person, chooses the existing record and can prepare an invitation from there.

## Who has not signed in yet (Manage › Members)

Built December 24, 2026; release status is in the [handoff](../HANDOFF.md). **Not signed in** on the list of members a leader manages narrows it to the people who have never opened a sign-in link, and Manage shows the count. **Share sign-in link** opens the phone's own share sheet (or copies the message) with one short message and the First time here link, which works with or without a prepared login. The app sends nothing.

- **Who sees whom:** the same rule as the list itself (`app_private.manages_member`): group leaders their group, unit leaders their unit, pastoral staff, member administrators and the owner everyone. The database decides and refuses everyone else.
- **What it says:** signed in or not yet. No date, no email, and nothing about whether a login was prepared.
- **Left out:** inactive records and the made-up test member.
- **Database:** `supabase/migrations/20261225080000_members_not_signed_in.sql`, one new read, `public.members_not_signed_in()`. Apply it before the build. Rollback: `drop function public.members_not_signed_in();`, after which the list shows everyone and says that who has signed in could not load.
- **Checks:** `node --experimental-strip-types --test tests/accounts/members-not-signed-in-database.test.ts` and `LVZ_HOME_V1_BROWSER=true npx playwright test tests/browser/home-manage-v1.spec.ts`.

## Match list (Manage › Match list)

Each name from the duty app sits next to the lvz.app member record it belongs to, so duty history later lands on the right person.

- **Who sees it:** every current group leader, pastoral staff, member administrators and the owner. Nobody else; the tile does not appear for them.
- **Owner adds names:** paste them, one per line (up to 400 per save; repeats are kept once). Apply the duty app's own name corrections before pasting. Names live only in the app's database, never in Git.
- **Suggestions:** a name that exactly matches one active or unassigned member record shows "Suggested". It is only a hint: names alone never prove who someone is, and a suggestion is never confirmed by itself.
- **Verifiers decide each name:** Confirm (or match to another record), or **Not this person or not sure** with a reason, which puts the name in the **Queue**. Any verifier can work the queue. **Start over** reopens a decided name. Every decision records who made it and is audited. If another verifier changes the row, check the refreshed row before deciding again.
- **Owner only:** **Leave out** (with a reason) for a name that is not coming over, **Remove** for an open name added by mistake, and **Approve the list** once every name is matched or left out. Approval locks the list; withdrawing it (with a reason) unlocks it.
- **Readiness** at the top: active members who can sign in, invitations waiting, new signups waiting for a leader, duty names matched, and matched people who can sign in. A switch waits until the people who use that app are in.
- **Lobby help card:** `/members/help-card` (signed-in members) prints a card whose QR opens **First time here?**, where a sign-up is offered as a match for an existing record.

Contact details are never part of the list or its member picker: names, group and unit, and whether the person can sign in.

### Hand the approved Match list to the Worship Duty importer

The importer reads the duty backup and a private `--names` JSON file. Use the approved Match list to prepare that file before the [Worship Duty move](../worship-duty/README.md).

1. **Review the same backup you will rehearse.** Use the importer's `namesIn(readBackup(backup))` helper on the private backup to check the source names after the duty app's spelling corrections. Resolve or explain each possible duplicate in Manage › Duplicates. Independently verify same-name people. If two different source people collapse to the same importer key after case, spacing or accents are normalized, stop and settle the source distinction first. When several source names refer to one person, verify each one before mapping them to the same record.
2. **Lock the decisions.** Resolve the Queue and verify that each confirmed row points to the intended active record. Check again for inactive or Unassigned targets, including records whose status changed since review. Hold any such row for explicit resolution before proceeding. If an inactive record is needed for history, bring it to the coordinator for a decision. Once the source names and approved exclusions are accounted for, the owner approves the list.
3. **Build and cross-check the private map.** With the authorized verifier session, use the existing signed-in Match list response, `GET /api/members/drive`, to confirm `approval.current` and copy the destination `memberId` from each confirmed row. Use `rows[].memberId` for the map value and confirm that it appears in `members[]` with status `active`. Use the corrected source name as the key. Include each confirmed name explicitly, including names the importer could match automatically. Use `"skip"` only for an owner-approved **Leave out**. Have a second authorized reviewer check every key and value against the locked list. Keep the backup, map and report in approved private storage outside Git. Share aggregate counts only.

Fictional map for two source names verified as one person and one approved exclusion:

```json
{
  "Ava Example": "44444444-4444-4444-8444-000000000101",
  "Ava Example Former": "44444444-4444-4444-8444-000000000101",
  "Zed Example": "skip"
}
```

#### Validation before apply

- Run the existing dry run with the same backup and map. A hosted dry run needs Anthony's approval for that run. Use the documented environment settings with credentials from the provider secret store.

  ```sh
  node --experimental-strip-types scripts/worship-import.mjs \
    --backup /abs/private/duty-backup.json \
    --names /abs/private/name-map.json \
    --report /abs/private/name-report.json
  ```

- Check that `check.names` equals confirmed plus left-out rows and equals the number of map keys after importer normalization. Independently compare distinct destination IDs to the confirmed people count. The example has three source names, two confirmed rows, one confirmed person and one left-out row.
- Require zero unexplained differences. Review the private report for unknown, shared, bad-map or inactive entries. Explicit overrides can suppress inactive warnings, so recheck target status independently. Reconcile source service and duty totals against dry-run counts, including differences caused by intentional skips, existing records and refusals. Confirm the rehearsal reports `dryRun: true`.
- Stop before apply if the backup, approved list, map, counts or member status disagree. The owner withdraws approval if a decision must change. Correct the reviewed row or source, reapprove, regenerate the map and repeat validation. After separate authorization for the actual import, use the same private map for the documented full-month side-by-side check before the switch.

## Invite several members (Manage › Access › Member invitations)

**Invite several members** lists every active member in your scope who has no login. Type each person's verified personal email, add one reason, and send up to 25 at a time (the mail plan is free with a daily limit and overages off). Each row is one ordinary invitation, sent one after another, so every rule of a single invitation applies; a failed row can be sent again without sending twice. A member who already has an open invitation shows **Invited**; sending again replaces it. It has been on in production since December 21, 2026 (`LVZ_BULK_INVITES_ENABLED`). Sending to real people still needs Anthony's yes.

## Duplicates and the roster check (Manage › Duplicates)

Pastoral staff, member administrators and the owner see **Manage › Duplicates** (plan ac-p03 and ac-p05). It holds:

- **Roster check:** active records and how many can sign in, possible duplicates, new signups waiting for a leader, active records with no group, and records with no private email or phone.
- **Possible duplicates:** pairs of active or unassigned records with the same name, the same private email or the same phone number (punctuation ignored). Contacts are compared in the database and never sent to the screen. A pair is only a hint: check with the person before merging.
- **Merge:** choose the record to keep (by default the active one, then the one with a login), say how you know it is the same person, and merge. The kept record must be active.
- **Merged** and **Undone:** every merge, who made it and why; tap one to undo it with a reason.

What a merge does, all in one step: the login moves to the kept record (the person signs in again); private contacts move when the kept record has none; Healing Concert tickets and registrations move; match list rows move; open invitations on the merged record end (and on the kept record when it now has the login); a pending signup leaves the leaders' queue; the merged record's group placement ends; the merged record becomes inactive. Nothing is deleted. History (audit, past placements, invitations, signup names, the person's past actions) stays on the merged record.

What a merge refuses: two records that both have a login (ask the person which one they use, then suspend the other); a switched-off login; the owner's record; a record with a current appointment or a pending move; two Concert tickets for the same event; and a merged-away record that already has its own entries anywhere else in the app (bookings, duties, contacts and so on). The message names the place, so the entry can be moved or ended first. Merges do not chain: undo one before merging either record again. While the Match list is approved, a merge or undo that would change a matched row is refused until the owner withdraws the approval.

### Recovery plan (how to undo a wrong match or merge)

Written before any real roster change, as the written rules require. It holds no names.

1. **Wrong match on the Match list:** open the row and tap **Start over** (or **Not this person or not sure**). If the list was approved, the owner withdraws the approval first, with a reason. Every change is in the audit log.
2. **Wrong merge:** Manage › Duplicates › Merged, open it and **Undo merge** with a reason. Undo moves the login, contacts, Concert tickets and registrations and match list rows back, puts a pending signup back in the leaders' queue, gives a placed record a new placement in the same group and unit, and restores its status. Invitations that the merge ended stay ended: send a new one. Undo is refused when something changed since (for example the login was replaced or switched off, or the merged record was reactivated by hand); then check the audit log for that member and fix it by hand with a leader.
3. **Several wrong merges, or a mistake undo cannot fix:** the nightly encrypted backup ([BACKUP.md](../BACKUP.md)) holds the whole database as it was before. A restore needs Anthony's yes each time; restore into a new project, read the affected rows, and correct production by hand rather than restoring over it.
4. **Before any history import** (the Worship Duty move): run the roster check, merge or explain every pair, and approve the Match list. Prepare and validate the private map with the [handoff checklist](#hand-the-approved-match-list-to-the-worship-duty-importer).

### Roster check on the live records (December 18, 2026)

Read-only, counts only, run against the hosted database before the Duplicates screen exists there: 75 active records (all placed in a group), 3 new signups waiting for a leader, 0 inactive; 1 active record has a working login; 74 active records have no private email or phone on file, so duplicates can only be found by name for now. **2 possible duplicates, both by name:** in each, an active record with no login and a new signup with the same name and a login, waiting for a leader. Neither pair has two logins. One pair can be merged now that the screen is live; in the other, the new signup holds Healing Concert tickets and a registration, which the merge now moves with it. Both pairs were merged on December 23 on Anthony's instruction (see [Status](#status)).

## Not built yet (next steps in the plan)

- Real signed-in checks on phones and the real TV (ac-p01).
- Moving demo code out of the live app (ac-f30): checked on December 18, 2026; it is only imported by the preview pages, which production redirects to sign-in, so it was left as it is.

## Database

Migration `supabase/migrations/20261218020000_accounts_onboarding_drive.sql` (additive). Tables `app_private.onboarding_matches` and `app_private.onboarding_match_approvals` (no browser access); functions `public.onboarding_drive()`, `public.onboarding_match_command(jsonb)`, `public.member_initials()`; trigger `role_assignments_keep_owner`. Rollback: redeploy the earlier build; it ignores all of this.

Migration `supabase/migrations/20261218171500_member_duplicate_merge.sql` (additive, applied December 18, 2026). Table `app_private.member_merges` (what each merge moved, for undo; no browser access); functions `public.member_duplicates()` and `public.member_merge_command(jsonb)` (`merge`, `undo`). Rollback: undo any live merge in the app, then redeploy the earlier build.

Migration `supabase/migrations/20261225010000_first_sign_in.sql` (applied December 23, 2026). Adds `consume_link_limits`, `consume_new_link`, `mail_refused`, `release_auth_attempt` (server only) and `signup_matches()` (merge reviewers only), and updates `member_merge_command` so an unused prepared login gives way to the one the person uses, with undo putting it back. Rollback: redeploy the earlier build; the functions can stay.

## Checks

`node --experimental-strip-types --test tests/accounts/accounts-onboarding-drive-database.test.ts tests/accounts/onboarding-drive.test.ts`, `npm run test:db`, `npx playwright test tests/browser/onboarding-drive.spec.ts` (fictional data). Duplicates: `node --experimental-strip-types --test tests/accounts/member-duplicate-merge-database.test.ts tests/accounts/member-merge.test.ts` and `npx playwright test tests/browser/member-merge.spec.ts`. First sign-in: `node --experimental-strip-types --test tests/accounts/first-sign-in-database.test.ts tests/signup.test.ts`, `npx playwright test tests/browser/enrollment.spec.ts tests/browser/suggested-match.spec.ts`, and on the local stack ([PLATFORM.md](../PLATFORM.md)) `scripts/test-signup-integration.mjs`, `scripts/test-auth-integration.mjs` and `scripts/test-member-login-integration.mjs --crowd --crowd-must-pass`.

## Status

**December 23, later.** 59 members without a login (54 active, five Unassigned) now have a prepared one, on Anthony's instruction, using the emails they gave with their Concert RSVP. No password was set and nothing was emailed; each person chooses a password from the link they ask for. 21 records still have no login. The first sign-in page and suggested matches above went live at 21:41 UTC. They were tested on a private copy with fictional people, including 67 people signing in on one network. On the live site one real password link, for the owner's own login, arrived and opened the page for choosing a password.

**December 23.** 75 active members, 3 with a working login. Nine records are Unassigned: one signup and eight serving members added on Anthony's instruction with no group and no login. A leader places each one in Manage before duties can be attached. The Match list has 49 of 60 names confirmed, 1 left out and 10 open. The two signups that shared a name with an active record were merged into it, moving their logins, contacts and one Concert ticket; both can be undone in Manage, Duplicates. Anthony directed these changes, and they were applied through the database with the same checks and audit records as the screens ([ledger entries](../HOSTED-MIGRATION-LEDGER.json) `serving_members_without_group` and `duty_name_matches_and_signup_merges`). No duties are attached and no invitations have been sent. The name by name review is kept outside Git.

**December 21.** Invite several members is available to authorized managers. Eligibility is rechecked before sending and activation. Opening the form sends nothing. No invitations or account merges were made during rollout. The owner loaded the 60 source spellings into the Match list for review. A match never creates a sign-in.
