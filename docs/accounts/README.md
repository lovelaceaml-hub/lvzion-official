# Accounts and the onboarding drive

Phase 0 of the one app plan ([plan](../plans/ONE-CHURCH-APP.md); plan page tab "Accounts and members"). Every member gets one lvz.app account before any old app switches over. Built and released December 18, 2026 (see the status at the end).

## What changed

- **Sign-in no longer runs a Concert step.** Linking a concert ticket someone registered with the member's email now happens when the member opens the Concert app (`linkConcertRegistration` in `lib/concert/routes.ts`), best effort as before.
- **The shared sign-in page has no Concert link or Concert styles.** Signing in for the Concert app (`/sign-in?continue=concert`) goes to Concert's own page, `/concert/sign-in`, which keeps the Concert look and the "Set up a concert registration account" link.
- **Leader forms never make a change twice.** Tapping again after a dropped connection resends the same request (onboarding panel forms).
- **Smaller avatar lookup.** The header reads only the member's initials (`member_initials()`), falling back to the old workspace read until the migration is applied.
- **The owner keeps at least one administrator appointment.** A database guard refuses ending or removing the owner's last member administrator, technical administrator or department administrator appointment, so owner-everywhere access is not lost by mistake.
- **Invitation email wording** no longer promises the link works for the full 24 hours.

Anthony's choices that this follows (plan page, 2026-12-17): minimum password stays 6 (ac-d01); the match list is verified by all group leaders (ac-d04). Assumed until he says otherwise: the lobby QR opens Request access (ac-d03).

## Match list (Manage › Match list)

Each name from the duty app sits next to the lvz.app member record it belongs to, so duty history later lands on the right person.

- **Who sees it:** every current group leader, pastoral staff, member administrators and the owner. Nobody else; the tile does not appear for them.
- **Owner adds names:** paste them, one per line (up to 400 per save; repeats are kept once). Apply the duty app's own name corrections before pasting. Names live only in the app's database, never in Git.
- **Suggestions:** a name that exactly matches one active or unassigned member record shows "Suggested". It is only a hint: names alone never prove who someone is, and a suggestion is never confirmed by itself.
- **Verifiers decide each name:** Confirm (or match to another record), or **Not this person or not sure** with a reason, which puts the name in the **Queue**. Any verifier can work the queue. **Start over** reopens a decided name. Every decision records who made it and is audited.
- **Owner only:** **Leave out** (with a reason) for a name that is not coming over, **Remove** for an open name added by mistake, and **Approve the list** once every name is matched or left out. Approval locks the list; withdrawing it (with a reason) unlocks it.
- **Readiness** at the top: active members who can sign in, invitations waiting, new signups waiting for a leader, duty names matched, and matched people who can sign in. A switch waits until the people who use that app are in.
- **Lobby help card:** `/members/help-card` (signed-in members) prints a card whose QR opens Request access, so a person with a record is matched to it and no second record is made.

Contact details are never part of the list or its member picker: names, group and unit, and whether the person can sign in.

## Invite several members (Manage › Access › Member invitations)

**Invite several members** lists every active member in your scope who has no login. Type each person's verified personal email, add one reason, and send up to 25 at a time (the mail plan is free with a daily limit and overages off). Each row is one ordinary invitation, sent one after another, so every rule of a single invitation applies; a failed row can be sent again without sending twice. A member who already has an open invitation shows **Invited**; sending again replaces it. Sending to real people needs Anthony's yes for that send (first need: Morning Prayer hosts before Monday, January 4, 2027).

## Not built yet (next steps in the plan)

- Merging duplicate records (ac-p05): before any duty history import.
- Roster preflight and the written recovery plan (ac-p03), kept outside Git if they hold names.
- Real signed-in checks on phones and the real TV (ac-p01).
- Moving demo code out of the live app (ac-f30): checked on December 18, 2026; it is only imported by the preview pages, which production redirects to sign-in, so it was left as it is.

## Database

Migration `supabase/migrations/20261218020000_accounts_onboarding_drive.sql` (additive). Tables `app_private.onboarding_matches` and `app_private.onboarding_match_approvals` (no browser access); functions `public.onboarding_drive()`, `public.onboarding_match_command(jsonb)`, `public.member_initials()`; trigger `role_assignments_keep_owner`. Rollback: redeploy the earlier build; it ignores all of this.

## Checks

`node --experimental-strip-types --test tests/accounts-onboarding-drive-database.test.ts tests/onboarding-drive.test.ts`, `npm run test:db`, `npx playwright test tests/browser/onboarding-drive.spec.ts` (fictional data).

## Status

Released December 18, 2026 with Anthony's yes: migration applied (ledger), main `9807143` deployed as `dpl_C8njnk9CqdLaJjc87EQoDTic3K5C`. Invite several members was merged after that release and goes live with the next one. Still to do: a real group leader opens Manage › Match list on a phone; loading real names and sending invitations each need Anthony's yes.
