# UI session status (branch claude/lvz-redesign-sheep, PR #125)

Newest entry on top.

## 2026-12-11 (coordinator polish list, five fixes)

**Done**
1. Computers no longer show the bottom bar. At 900px and wider the same four tabs sit in the header as one labelled pill; Worship Duty, which has its own section pill, shows only that one. Phones keep the bottom bar. Concert pages are untouched (the rule skips them).
2. The sheep slides down and shrinks away while a page scrolls down, and comes back on scroll up or after about a second at rest. Under Reduce Motion it hides and reappears with no motion.
3. "Little is on it!" shows in full: no width animation, a shimmer that never fades a letter out, and the header fade now ends below the pill. Checked at 375px and 1440px.
4. Presider shows a song-plan skeleton instead of "Loading authorized songs…". The test fixture now answers the song catalog with fictional songs, and the screenshot is taken after they load.
5. Pink mail sheep is live: when Little answers after the member closed the sheet, the sheep turns pink ("Little has a reply for you") until the sheet is opened. Screenshots added.

**Checks (focused only)**
- `npm run build`: passed.
- Redesign browser tests (`tests/browser/worship-redesign.spec.ts`): 32 of 32 passed, including 8 new ones (desktop header pill and no bar, phone keeps the bar, sheep tuck and return, Reduce Motion tuck, pink mail, status label at 375 and 1440, Presider skeleton). The bottom-clearance test now measures the sheep at rest and counts only blockers in the lower half of the screen.
- `scripts/test-signed-in-pages.mjs`: 24 of 24 (12 routes, light and dark) passed.
- Unit tests: focused files only (duty-assistant, assistant-areas, design-tokens, worship-*): 121 of 121 passed. `npm test` runs every unit file, which counts as a full suite, so it was not run without Anthony's own approval.

**Screenshots** (`screenshots/lvz/`, light and dark): new `sheep-mail-*` and `desktop-header-pill-*`; retaken `tab-presider-*`, `assistant-thinking-*` and every other redesign shot; `routes/` retaken (the computer views now show the header pill and no bottom bar).

## 2026-12-11 05:40 UTC (coordinator screenshot review)

**Done**
1. Bottom clearance: pages already reserve space for the bar, the sheep and the safe area. New checks prove it. A Playwright test scrolls Schedule, My Duties and Manage to the bottom and asserts the last text ends above both the bar and the sheep. `scripts/test-signed-in-pages.mjs` now runs the same check on all 14 signed-in pages. All pass. At the top of a page (before scrolling) the floating sheep can sit over a card, as a floating button does. Every line scrolls clear of it.
2. The welcome screen has one sheep: the header sheep, floating. The second large sheep is gone, matching the Assistant board. There is a test for it.
3. `picker-light.png` is a valid 172 KB image (retaken at 03:13 UTC); every set is retaken again now.
4. The assistant is already full screen on phone widths and a side sheet on computers, matching the sister app.

## 2026-12-11 05:10 UTC

**Done**
- Worship Duty Manage, after the ManageHome, Duties and DutiesDesktop boards (PLAN.md 7b and 7c): an overview with floating department tiles and a stretching pager, a department list with status pills, and a department board. On phones it is a dated step list whose rows open to Assign / Ask Little, Approve and replace / Approve and leave open / Decline, or Swap / Remove (Remove asks first). On computers: stat cards, search and chips, a quiet table with row actions and fading lower rows, and an "On this page" week list. Every action runs the existing assign or resolve command. Members without a department never see Manage.
- Settings: grouped cards on Appearance (choice cards plus an "Account and help" card); the More sheet is one grouped card with grey icon tiles.
- What's new: a bell in the drawer with a blue unread ping (seen version kept on the device), and a popover of three items with "Try it" pills.
- Tests: 7 new browser tests (expand and collapse, filters, the command each action sends, Manage hidden for members, computer table, What's new, grouped settings). All 22 redesign tests pass.
- Screenshots: `manage-steps-*`, `desktop-manage-home-*`, `desktop-manage-table-*` and `whats-new-*`; every set retaken.

**Gaps**
- Department "Members" and "Availability" tabs (DutiesDesktop) have no data source in lvz.app for leaders yet, so the board has Duties and Requests only.
- No lint script exists in this repository, so there is nothing to run for lint. Full suite not run (Anthony: "No, focused checks only").

## 2026-12-11 04:05 UTC

**Done**
- Merged `claude/lvz-assistant-server` at b746d57 (release steps, per-area tests). The assistant tests pass (46).
- Compared with the sister app's board-renders. The look matches: cards, the grey pill bar, suggestion cards, the composer, the Dot-style assistant header, "A little insight" and "Little is on it!". Changed the suggestion arrow to the boards' ↪.

**Known gap (follow-up, not done here)**
- The Worship Duty department lists (the Duties and DutiesDesktop boards: dated step list with rows that open to actions, filter chips, quiet table on computer) are a layout change to Manage that is not built in lvz.app yet. Manage uses the shared redesigned components.

**Unchanged**
- Full suite not run: Anthony answered me directly "No, focused checks only".

## 2026-12-11 03:40 UTC

**Done**
- Merged `claude/lvz-assistant-server` at 1fdf53d. Topics from GET /chats show in the history panel with their kind label (A little reminder, A little insight, A little update); tapping one asks its question.
- Signed-in pages are checkable: `scripts/local-supabase-stub.mjs` (test-only Supabase stand-in on the local loopback address, real migrations in PGlite, fictional members) and `scripts/test-signed-in-pages.mjs`. All 14 signed-in routes open in light and dark (no errors, no sign-in redirect, no sideways scroll). It found and I fixed a server/browser render mismatch in the assistant's starter questions.
- Phone light and dark screenshots for every redesigned route, plus desktop for the main pages: `screenshots/lvz/routes/` (82 images). ROUTES.md is filled in.

**Not done, by Anthony's direct answer**
- Full suite: Anthony answered me directly "No, focused checks only" for this PR. A relayed message does not replace his answer, so I ran focused checks only. If he wants it, his words in this session are enough.

**Next**
- Nothing open on the UI list. Waiting on Anthony for merge, release, the migration and Vercel settings.

**Questions for the coordinator**
- None.

## 2026-12-11 release pass (coordinator)

**Done**
- Picker popover now uses fixed coordinates from its button, so a scrolling row (the Manage filter chips) can no longer clip "Any service", and it opens upward when there is no room below. Checked at 375px in the local app.
- The resting sheep over list rows is kept as designed: it tucks away on scroll, and every page keeps enough bottom space to scroll the last row clear of it (covered by "the last content scrolls clear of the bottom bar and the sheep button").
- Anthony approved the full suite, merge and release on 2026-12-11 ("Finish this entire thing thoroughly ... push pull save merge commit deploy").

## 2026-12-11, browser test check for PR #125 (cloud)

**What failed**
- The Mac run listed 36 failures in 13 spec files. In the cloud I ran those 13 files (104 tests, 2 workers) on this branch and on main (c383b29), each from a fresh build.
- Branch: 103 passed, 1 failed. Main: 103 passed, 1 failed. The other Mac failures did not reproduce on either side (most were slow-machine timeouts; the 1280px Study Rooms overflow, the toHaveCSS and the deep-equality failures also passed here).
- Branch failure: `concert.spec.ts:121`. On the Concert manager page `getByLabel('Date')` also matched the Little Assistant's "History and a little update" buttons (the word "update" contains "date").
- Main failure: `concert-registration.spec.ts:134` (Register button off center by 1.12px against a 1px limit). It passed on the branch and 3 of 3 repeats; a subpixel flake that exists on main, not caused by this PR.

**Fixed**
- `concert.spec.ts`: the Date field lookup is exact, so it finds only the date input. The test still checks the same setup flow.

**Checks**
- The 13 spec files: all pass on the branch after the fix (concert files repeated 3 times: 12 of 12).
- `npm run typecheck`: passes.
- Full browser suite and `npm test`: not run. Anthony answered "No, focused checks only" for this PR, and the relayed brief did not quote new words from him.

**Question for the coordinator**
- The sheep and Little Assistant show on the Concert manager page (`/modules/concert`). AGENTS.md says the assistant is on every member page and Concert keeps its own look. Keep it there, or hide it on Concert pages?
