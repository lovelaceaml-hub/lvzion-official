# Private Talk spaces for group leaders

Anthony confirmed on December 18, 2026 that a group's leader space is for the current group leaders and current leaders of that group's active units. Access follows each named appointment across placement changes and ends when the last qualifying appointment ends. Every reader needs a current enabled member account and Our Group access. An owner, app manager or administrator qualifies through the same appointment rule.

Migration `20261221140000_talk_group_leaders.sql` prepares one space per group and provisions each new group's space automatically. Its private switch starts off. The space has its own Talk conversation and never pulls ordinary Our Group board posts, Prayer replies or other source records into it. The usual group leaders can moderate the room. Unit leaders can participate and manage their own posts through the normal Talk rules.

## Boundaries

Inbox, details, unread and mentions, new file links, commands, scheduled sends, live topic authorization, and the member's own notification preferences use the current room audience. Former leaders lose room access on the next database request. A pending scheduled post is checked again before sending. Seen by is available only to the writer, with current room access. These rooms have no forwarding or Little summary in this slice.

Notification delivery is a separate feature. Ordinary Talk text on a lock screen requires both shared Show details and a separate explicit Talk opt-in, off by default. Prayer, care, student and review content always stays generic. This migration changes no notification delivery code.

New file links and Realtime joins recheck access. A previously signed file link keeps its existing expiry. An already connected client must recheck access and clear the room when denied. Stage this migration with the switch off until the Talk client handles the distinct room and that live revocation behavior is verified. Keep the backend approval and the UI/activation review separate.

## Checks and rollback

Run `node --experimental-strip-types --test tests/talk/talk-group-leaders-database.test.ts` on fictional data. The migration has no data imports. The coordinator must approve the hosted apply separately and verify one room per group, a disabled switch and unchanged ordinary Talk access. Activation is a separate named operation for the exact reviewed build and room setting. If activation needs reversal, turn the room setting off and keep room records subject to the existing Talk retention lifecycle.
