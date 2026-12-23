# LV Zion design contract

One near-colorless look for every app (Anthony, December 10 and 11, 2026) with the [compact core app pattern](redesign-2026-12/LVZ-APP.md#compact-core-apps) (December 21, 2026). The rules are in [AGENTS.md](../../AGENTS.md). Frame, drawer, sheep and Little: [LVZ-APP.md](redesign-2026-12/LVZ-APP.md). This page covers the shared pieces and how an app uses them.

Mother's Love, Concert (with RSVP, tickets and QR check-in) and the TV output keep their own looks. Worship Duty follows its dated exception in AGENTS.md.

The October 2026 looks (Liquid Opal, a palette per app, the Theme Atlas gallery) are retired. Git history keeps them.

## The pieces

| What | Where | Notes |
| --- | --- | --- |
| Tokens: colors (light and dark), type, spacing, radii, motion | `styles/lvz-tokens.css` | The only place colors are defined. Some older token names (`--lvz-glass`, `--lvz-action`) remain and resolve to plain fills. |
| Shared building blocks (`ui-` classes) | `styles/lvz-ui.css` | Headings, rows, tags, fields, buttons, notices, empty states, sheets, the pinned main action. |
| React kit | `components/ui-kit.tsx` | `PageHeading`, `SectionHeader`, `TextAction`, `Glass`, `QuickGrid`, `StatTile`, `StatGrid`, `SearchField`, `Segmented`, `DateStrip`, `IconBox`, `Row`, `Tag`, `Tray`, `EmptyState`, `initialsOf`. |
| Picker | `components/picker.tsx` | Every single choice uses it. |
| App frame: header, drawer, tabs, More sheet | `components/app-frame.tsx`, `components/app-frame.css` | Drawn once by the root layout. Modules never draw their own header or bottom bar. |
| Module registry: route, title, icon, themed or compact | `lib/module-styles.ts` | The frame reads it to set `data-lvz-module` and `data-lvz-compact`. |
| App icons | `components/module-icon.tsx` | Used by the Apps sheet, the drawer and Home. |
| Appearance (Light, Dark, System) | `lib/appearance-preference.ts`, `lib/appearance.ts`, `components/appearance-sync.tsx`, `/appearance` | Applied before first paint as `:root[data-lvz-scheme]`. The TV player ignores it. |
| Swipe between tabs | `lib/use-swipe-tabs.ts` | Every tabbed view. |
| Script copies of base colors | `lib/design-tokens.ts` | Manifest and theme-color meta only. |

## Rules for every screen

- Type is the phone's own system text: 12, 14, 16 (body and every input), 18, 22, 30 and 40px. Spacing moves in 4px steps.
- Every tap target is at least 44px. Fixed bars never cover a focused field.
- Text reaches 4.5:1 contrast in light and dark (`tests/appearance.test.ts`). Light quiet text is `#6a6a6f`; do not go lighter.
- Empty states are a short line with an action when useful. Errors say what happened and what to do next. Never show sample records as a fallback.
- Church rules: minimal and professional, no cross or church imagery, no emoji as decoration.
- Signed out (401) shows Sign in. Not allowed (403) says the app is not available for the account.

## How an app adopts the design

1. Register it in `lib/module-styles.ts` with its route, title and icon. Compact styling applies unless it is marked `themedLayout` or `ownPalette`.
2. Compose screens from the kit and the `ui-` classes. Module CSS uses tokens only: no hex colors, font names or pixel radii.
3. Register its tabs with `<FrameControls left={...} right={...} more={[...]}/>`. Pass `title` when a view needs a different header title.
4. Check a narrow phone, dark mode, 200% text, keyboard focus, both [iPhone Duo](iphone-duo/README.md) screens and a computer.

`node scripts/design-sweep.mjs <folder>` captures screens at 390px and 1280px on fictional fixtures.
