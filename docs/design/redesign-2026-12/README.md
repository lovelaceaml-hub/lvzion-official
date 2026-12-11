# Worship Duty redesign on lvz.app (December 2026)

Anthony's December 10, 2026 redesign of Worship Duty, carried over from worship-duty-app (PR #73, `docs/design/redesign-2026-12/`: PLAN.md, the artboards and the sheep). It applies to the Worship Duty module only; the other apps keep their Liquid Opal look.

## What members see
- **Look:** near-colorless. Canvas `#f7f7f8` / `#0e0e10`, white or `#18181b` cards, ink `#111113` / `#f2f2f3`, black primary buttons (white in dark). Color only for meaning. Light and dark follow the phone (the app's System appearance). Tokens: the `worship-duty` scope in `styles/lvz-tokens.css`.
- **Bottom bar:** icons only with one grey pill that slides behind the active item; names stay for screen readers and tooltips. Order: Schedule, My Duties, Apps (center launcher, kept), Manage or Presider (or Home when the member has neither), More. Computers also get a section pill group under the title. The frame option is `dock="icons"` on `FrameControls`; no other app uses it.
- **Sheep button:** above the bar on the right. It opens Duty Assistant and shows the most important waiting item.
- **Duty Assistant:** welcome with a floating sheep and suggestions, "What's new" items that jump to the right place, my question in a grey bubble, answers that rise in word by word, Yes (black) and No (outlined) for every save, a thinking sheep with pulsing dots, a pill composer, history (last 3 days, then Archive), questions left today (30 a day) and a friendly limit-reached card. API: [docs/assistant-api.md](../../assistant-api.md).
- **Motion:** small, CSS only, and all of it off under Reduce Motion.

## Which sheep shows (highest first)
| Sheep | lvz.app source |
|---|---|
| Red ✕ | A duty in a department I schedule is empty within 7 days; or my change request was declined (until I open the assistant). |
| Yellow ⚠ | Change requests waiting for me as a leader; a member on my department's duty marked that day off; presider songs not confirmed within 3 days. |
| Orange bell | I serve today or tomorrow (Las Vegas date). |
| Blue i | A duty was added for me since I last opened the assistant on this device. |
| Purple sync | One of my upcoming duties was removed since I last looked. |
| Pink mail | **Not used yet.** lvz.app has no feedback inbox and the assistant answers while it is open, so nothing can be "waiting". |
| Green ✓ | My change request was approved (until I open the assistant). |
| White | Nothing new. |

Not carried over: "changes still saving offline" (lvz.app saves online only), Lottie celebrations (the Yes burst is CSS), the "+" file button in the composer (no upload behind it).

"Seen" is remembered per member on the device (`localStorage`, key `lvz:wd-seen:<member id>`). The first visit on a device starts from what is there, so old items do not light up. Leader items (red empty duties, yellow) stay until handled.

## Screenshots
`screenshots/lvz/`: phone 390×844 at 2x, light and dark, on fictional data. Each tab (`tab-*`), the bottom bar (`bottom-bar-*`), every sheep state (`sheep-*`), the assistant welcome, thinking, Yes/No, saved, history with archive and limit reached (`assistant-*`), and a computer view (`desktop-schedule-*`). Retake with:

```
npm run build
LVZ_REDESIGN_SHOTS=docs/design/redesign-2026-12/screenshots/lvz npx playwright test worship-redesign-shots --trace off
```
