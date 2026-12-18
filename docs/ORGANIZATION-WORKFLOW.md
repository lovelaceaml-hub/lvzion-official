# Organization and member placement

How members are organized and who may change what. Step-by-step screens are in the [member guide](USER-MANUAL.md#for-leaders-placing-members); the rules below are enforced in the database (`app_private` command functions), not only in the page.

## Current organization

Imported on 2026-10-24 from the owner's sheet and leader screenshots in one transaction (not in Git; recorded as `organization_import` in the [ledger](HOSTED-MIGRATION-LEDGER.json)):

- Age categories: Brothers/Sisters, Student Brothers, Student Sisters, Pastoral Staff.
- 18 groups, each named for its leader, and 3 units.
- 75 active members, 72 of them placed in a group without a unit; 17 group leaders, 2 unit leaders, 4 pastoral staff.
- The original placeholder structure (four categories, two groups each, two units per group, created 2026-10-14) was deactivated, not deleted, so its audit history remains.

## Rules (Anthony, 2026-10-24)

- **Placement is Age category, then Group, then an optional Unit.** A member has one current primary placement (`public.member_placements`, `unit_id` may be empty). When a unit is given it must belong to the group.
- **Leadership is independent of placement.** A `group_leader` or `unit_leader` appointment (`app_private.role_assignments`) gives authority over the group or unit it names, wherever the leader is placed. A member can be placed in one group, lead a unit there and also lead another group. Their own directory and My Group views still follow their placement.
- **Unit-scoped features apply to unit-placed members only** (for example Gospel Planning Member Updates). Group-only members take part at group level.
- **Every approved app is open to every signed-in member**, including Unassigned members; see AGENTS.md.

Migration `20261024170000_open_access_group_placement.sql` implements these rules; it was applied to the hosted database on 2026-10-24 (hosted version `20261024170000`).

## Who may do what

| Authority | Comes from | May |
|---|---|---|
| Organization authority | a `pastoral_staff` or `member_administrator` appointment | everything below for every group; create, rename and archive categories, groups and units; appoint and end group and unit leaders, pastoral staff and member administrators; move members between groups directly |
| Group leader | `group_leader` appointment for that group | see and place members of that group, including group-only members; move members inside the group; request transfers out; accept or reject transfers into the group |
| Unit leader | `unit_leader` appointment for that unit | see and place members of that unit only; never group-only members |
| Department administrator / manager | `department_administrator`, `department_manager` | departments and department membership only |
| Technical administrator | `technical_admin` | technical settings only; appoints other technical administrators |

Nobody can change their own appointments. Organizational, department, technical and app roles are separate; none grants another, and a leadership title gives no app management rights (that takes an app `manager` grant). The bootstrap owner is manager of every app through `app_private.is_owner()`.

## Workflows

- **New signups** start Unassigned (status `intake`). A leader who manages the destination verifies identity and membership independently, then places the member in a group with an optional unit, or declines. A confirmed email never proves membership. Names alone never establish identity.
- **Existing members without a login** get an invitation at their verified personal email; they choose their own password. Never create a duplicate record for someone who already signed up.
- **Moves inside a group** are immediate for whoever manages the destination. **Moves to another group** are immediate only with organization authority; otherwise they are a transfer request that a leader of the receiving group (not the requester) or organization authority accepts. A newer move cancels pending requests.
- **Appointments** last until someone with the right authority ends them; moving the member does not end them.
- **Suspending** a member disables their account link without deleting history.
- Every command takes the actor from the verified session, checks authority in PostgreSQL, uses a request receipt so a retry never doubles a change, and writes an audit event with the reason. Archiving is refused while an entry still has children, placements or appointments.

## Data

Tables: `public.age_categories`, `public.church_groups`, `public.church_units`, `public.members`, `public.member_placements`, `public.departments`, `public.department_memberships`; private: `app_private.role_assignments`, `transfer_requests`, `invitations`, `self_service_enrollments`, `account_links`, `command_receipts`, `audit_events`. The ordinary directory shows names only, limited to the member's own group; private contact details are never shown to other members.

A roster import needs Anthony's explicit approval, a duplicate review and a recovery plan. Rehearse it with `scripts/roster-preflight.mjs` ([Platform checks](PLATFORM.md#checks)); never commit a real roster. Duplicate records found in the app are merged (and undone) in Manage › Duplicates; see the [accounts guide](accounts/README.md#duplicates-and-the-roster-check-manage--duplicates) and its recovery plan.
