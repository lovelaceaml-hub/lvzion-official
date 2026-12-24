# Worship Duty redesign: shared design source for lvz.app

The December 2026 redesign has been live since December 11, 2026. Current rules are in [LVZ-APP.md](LVZ-APP.md) and the [design contract](../LVZ-DESIGN-CONTRACT.md). The other files here are the approved design sources. The first plan, artboard pictures and web sheep are in Git history before December 24, 2026.

| Path | What it is |
|---|---|
| `artboards/` | The approved design, exported Dec 10, 2026 from the "Worship Duty redesign" design project. Eight artboards plus `canvas.json` (notes and layout). |
| `sheep/source/*.png` | Larger cut-outs, including spare colors (black, blue, cream, lavender, mint, navy, pink). The app uses the images in `public/sheep/`. |
| `LVZ-APP.md` | How the redesign is built in lvz.app: every app, the drawer and bar, and the sheep mapping. |
| `references/claude-mobile/` | Frames from Anthony's Claude mobile recording: drawer, list screen, popover picker, focused composer, pinned primary button. |

## Viewing the artboards

```bash
cd docs/design/redesign-2026-12/artboards && python3 -I -m http.server 8765
```

Then open `http://localhost:8765/Main.dc.html` (or any other `.dc.html`). Opening the files directly may not run their scripts.

## Rules

- The design applies to the whole of lvz.app: every screen, list, form, dialog and menu. The sheep assistant is reachable from every page.
- Light and dark follow the phone. Color is used only for meaning.

## Assistant name and voice (updated Dec 10, 2026; this replaces the earlier version)

- Official identity: **Little Assistant**. Tagline: **"Always here to lend a little help."**
- Personal name: **Little**. Use it in friendly, conversational copy; use "Little Assistant" for titles, the button's accessible name, settings and docs.
- Replaces "Duty Assistant" everywhere in lvz.app (screens, aria-labels, notifications, assistant replies, docs, tests).
- The word "little" is a brand theme across the whole app. One label per kind of moment:

| Moment | Label |
|---|---|
| Conversation (composer, button, menu entry) | Ask Little |
| Background task / thinking state | Little is on it! |
| Notifications and reminders | A little reminder |
| Proactive suggestions | A little insight |
| Daily briefing / what's new | A little update |

- Anthony's message used "Little Helper" in two sample lines; the coordinator kept the two names he set (Little, Little Assistant) so there is no third name. Switch to "Little Helper" only if Anthony asks.
- Tone: warm, personal, plain. Not technical. Don't overuse "little" in ordinary UI text; keep it to the moments above and the assistant's own voice.
