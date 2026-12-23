# Talk moderation review

Anthony approved the three Talk reporting screens for implementation on December 18, 2026. The [approved moderation review](https://github.com/lovelaceaml-hub/lvzion-official/pull/313) covers Talk and report, Home and Needs you, and the review case. The source review is [moderation revision 1](https://github.com/lovelaceaml-hub/lvzion-official/blob/fcef0de/docs/talk/design/moderation/index.html).

The queue and case page are available at `/talk/reports` when `LVZ_TALK_MODERATION_ENABLED=true` and membership is active. An individual URL uses `?case=<id>`. A signed-out viewer returns to the queue after sign-in. The Home entry is the no-props default export from `components/talk/report-need.tsx`. It reads `GET /api/talk/reports/count` and shows a generic count for current reviewers. Link destinations apply authorization independently.

An opened case presents only the authorized report projection. The queue includes dates and outcomes; reporter identity appears in the case detail. Closed cases show outcome, dates and reporter identity for 90 days. Reopening a tab or restoring the page rechecks access and clears the old detail during the read. The browser submits a case ID and outcome through the existing mutation, displays a confirmation only for removal, and reads the case again after the write. The API and database authorize the selected case under the current member session.

Run `node tests/talk-review-browser/run.mjs` with Node 24 and Chromium installed. Set `LVZ_CHROMIUM_PATH` to a local browser executable where needed. The isolated harness mounts the real pages and API with a fictional membership fixture. It covers the default-off gate, keyboard and responsive behavior, access revocation, open and closed projections, and removal and dismissal.

The [December 18 release](../HANDOFF.md#release-history) enabled reporting. A signed-in check opened the queue. No report was submitted or resolved in production for testing.
