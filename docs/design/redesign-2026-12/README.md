# Worship Duty redesign: shared design source for lvz.app

This folder is the single source of the design for every agent working on lvz.app. Merge branch `claude/lvz-design-refs` to get it, read this folder before touching UI, and add new design material here (not elsewhere) so everyone sees the same thing.

| Path | What it is |
|---|---|
| `PLAN.md` | The full approved plan: tokens, bottom bar, sheep notification priorities, assistant, motion. |
| `WORSHIP-DUTY-README.md` | Decisions as recorded in the Worship Duty app (lovelaceaml-hub/worship-duty-app PR #73). |
| `artboards/` | The approved design, exported Dec 10, 2026 from the "Worship Duty redesign" design project. Eight artboards plus `canvas.json` (notes and layout). |
| `previews/` | One PNG per artboard, for quick viewing without a server. |
| `sheep/app/*.webp` | Sheep images ready for the app: white, info, check, warning, x, bell, sync, mail. |
| `sheep/web/*.png` | The same eight sheep as transparent PNGs. |
| `sheep/source/*.png` | Larger cut-outs, including spare colors (black, blue, cream, lavender, mint, navy, pink). |
| `LVZ-APP.md` | How the redesign is built in lvz.app: every app, the drawer and bar, the sheep mapping, what was not carried over, and how to retake screenshots. |
| `screenshots/lvz/` | Phone and computer screenshots of lvz.app, light and dark, on fictional data. |
| `references/claude-mobile/` | Frames from Anthony's Claude mobile recording: drawer, list screen, popover picker, focused composer, pinned primary button. |

## Viewing the artboards

```bash
cd docs/design/redesign-2026-12/artboards && python3 -I -m http.server 8765
```

Then open `http://localhost:8765/Main.dc.html` (or any other `.dc.html`). Opening the files directly may not run their scripts.

## Rules

- The design applies to the whole of lvz.app: every screen, list, form, dialog and menu. The sheep assistant is reachable from every page.
- Light and dark follow the phone. Color is used only for meaning.
- Nothing here is merged to main or released until Anthony says so.

## Assistant name and voice (decided Dec 10, 2026)

- Official product name: **Little Assistant**. Tagline: **Your little companion in Zion.**
- The sheep mascot may be called **Little** for short, in friendly copy. Keep "Little Assistant" for titles, buttons, labels and accessible names.
- It replaces "Duty Assistant" everywhere in lvz.app (screens, aria-labels, notifications, assistant replies, docs, tests).
- Sample copy:
  - Ask Little Assistant
  - Your Little Assistant has an update.
  - Let Little Assistant handle that.
  - Little Assistant is working on it.
  - Your daily briefing from Little Assistant.
- Tone: warm, personal, plain. Not technical.
