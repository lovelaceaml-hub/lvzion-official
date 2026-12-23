# Home and Manage preview

**Live since December 21, 2026** (`LVZ_HOME_MANAGE_V1`). This folder keeps the approved design review. See [Settings](../../PLATFORM.md#settings) for the switch.

Open `index.html` in a browser with `app.html` beside it. This is an offline design review with fictional records. Before reconstructs the current flow from the released Home and workspace source and December design references. It is an interactive approximation. After proposes one member area with one agenda and one doorway into authorized work. All project application routes and server behavior are outside this preview.

## Review v1

Anthony approved implementation of all nine v1 pages on December 18, 2026. This approval covers the proposed layouts and flows.

Start with **Home → Member**, choose **Compare**, then choose **Duo outer** and **Duo inner**. Select **Leader** to see Home with its review queue. Under **Manage → Group leader**, follow **To review → Placement** in After. Before has an extra **Open management tools** step. At narrow host window widths the two device previews stack. Use Before or After to review one pane at a time.

| Page | Decision to review | Status |
|---|---|---|
| Home | Lead with pinned notice and Needs you, then authorized review work, My Week and Today. Keep Quick access on Home with Apps in the frame. Use the existing quiet palette and divider-free rows. | Approved for implementation, 2026-12-18 |
| Manage | Put queues and authorized destinations on the same page. Keep module actions in their own apps. | Approved for implementation, 2026-12-18 |
| My Week | Keep one agenda with a Calendar view. Land old workspace week links in the same place and keep Subscribe. | Approved for implementation, 2026-12-18 |
| My Group | Keep the current directory address, placement scope and names-only presentation. | Approved for implementation, 2026-12-18 |
| Profile | Keep the current address and a single route back to Home and My Week. | Approved for implementation, 2026-12-18 |
| Apps | Keep the same entry from every page and use Home favorites as a view of the same pin order. | Approved for implementation, 2026-12-18 |
| Settings and Home cards | Hide from Home, undo the hide, or restore in Settings. Keep all three conditional cards. | Approved for implementation, 2026-12-18 |
| Little Assistant | Keep the sheep and its Needs you count. Open beside Home on the upright inner screen. | Approved for implementation, 2026-12-18 |
| Notifications | Preserve the existing destination and notification settings path. | Approved for implementation, 2026-12-18 |

Choose **Keep After**, **Keep Before** or **Adjust** on each page, or approve the named v1 pages explicitly in chat. **Decision record** shows local readback for copying. **Reopen** clears a page vote and **Undo** restores the previous decision. The vote record persists on the review origin if browser storage is available. Demo card and pin edits persist while navigating within a pane and reset when the pane reloads. There is no shared review sync.

## Compatibility and visual scope

- Preserve `/members`, `/members/manage?tab=week|people|manage|profile`, supported `view` values, `?apps=1`, notification, calendar and Home card settings, and module destinations. Test them with **Original route** in the viewer. The preview uses local navigation and mock destinations. Its proposed `/members?view=week` address is for review. Keep existing aliases working if a different canonical route is chosen.
- Keep role checks where the current server enforces them. The fixture distinguishes signed-out, intake, member, group leader, app manager and owner. A group leader's sample includes a placement queue, scoped account access and Match list. Duplicate resolution and app switches remain restricted. An app manager's sample manages Worship Duty only. The examples do not define the full entitlement matrix.
- Share the existing frame, Apps favorites, My Week data contracts and Home card eligibility and storage when implementing. Use existing approved module and placement rules, including unplaced member access to approved apps and independently appointed leaders. Keep the exact server checks for sign-in return, pending or revoked access, transfers, matches, placement, app reviews and duplicate recovery.
- Audit the selectors specific to the retired member tab strip in `components/members.css`, and the former Home period strip, divider and desktop community rail in `components/member-home.css`. Remove styles only after all callers are checked. Keep Calendar internals, shared tokens and components, module and exception styling, preferences and deep-link validation.
- Duo targets from the project guide are approximate CSS viewport sizes. The preview uses the sideways touch rail, the upright bottom bar and the upright inner assistant pane. Live safe-area insets, fold segments, Safari and accessibility hardware need independent verification.

## Focused verification

From this folder, with the repository's Playwright package and Chromium installed, run `node check.cjs` under Node 24. To use a locally installed Chromium, set `LVZ_PREVIEW_CHROMIUM` to its executable path. Pass an existing directory as the first script argument to keep screenshots. With no argument it defaults to the OS temp directory. The browser uses a disposable profile and Chrome's mock keychain option.

Browser cases cover the two variants and both primary roles at six mobile poses and desktop, both permission and old-link directions, 200% text in dark mode, named icon targets and horizontal overflow, the three card hide/restore paths, Apps pin and reorder, keyboard dismissal and focus return, Little switching between sheet and side pane, empty/loading/retry states, and saved page decisions. Baseline and proposal are reconstructed from matching fixtures. Production accessibility, authorized session behavior, data services and physical Duo geometry require a separate check.

## Adoption and reversal

Only an offline prototype can be reviewed or approved here. After the Rooms switch is verified and design is approved, implement and test the named approved pages on an integration branch. Before release, verify the original URL matrix on the exact candidate, test sign-in and actual entitlement changes, confirm all card and preference states, walk both physical Duo screens, and have a known-good pre-Home deployment and release authorization. The prototype can be dropped or removed as a documentation-only change. A future production UI rollback should restore the pre-Home routing and frames on the verified fallback for that release, then recheck the Home, Manage, Apps and sign-in links. This preview carries no schema or state migration.
