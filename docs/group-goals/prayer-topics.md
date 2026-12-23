# Prayer topics and daily counts

The Care form still creates a prayer topic. Eligible members can open **Prayer counts**, enter their own count for Today or another Las Vegas date, and save. A save replaces the day's count. Zero clears it. Existing Praying reactions stay separate and do not become prayer counts. **Daily history** shows the member's and group's totals and distinct active days. Several people praying on the same date still count as one active group day.

In a group-visible topic, group-wide readers see contributors in name order beneath the editor, with each person's total and active days. Open a name for that person's dated counts. Only the signed-in member's own count is editable. The editor explains sharing beside the count before saving. A member who only has row-scoped Care access sees aggregate counts without the contributor list. Leaders-only prayers stay on the existing Care flow.

**Reply** remains available after a group-visible topic is answered while it is visible in Care. Replies use the existing author and moderator rules. Counts and replies stay in Care and away from Little, public pages and push delivery.

This follows [the v3 reference](https://github.com/lovelaceaml-hub/lvzion-official/blob/dbfbc26/docs/group-goals/prototype/PRAYER-CONTRIBUTORS-V3.md), with the later preference to show contributors directly in the opened topic. On a wider screen the topic list and editor sit alongside one another. The count editor uses the platform date field.

## Production and verification

The server flag `LVZ_GROUP_PRAYERS_ENABLED` is on in production and off when unset. Both member routes are gated and use the current signed-in member. Opening a topic reads personal counts, group totals and any authorized contributors in one snapshot. The open panel refreshes in the background while visible and checks again on return. A denial or failed recheck clears the previous snapshot. A successful refresh preserves an unfinished count on its original date and version. If someone changes the saved count from another device, the editor shows the latest count for review before another save.

The [December 18 release](../HANDOFF.md#release-history) applied all three migrations and enabled the flag in production. A signed-in browser opened the new topic form. No real counts or replies were created during verification. An authorized rollback can turn the flag off without altering topics, counts or replies.
