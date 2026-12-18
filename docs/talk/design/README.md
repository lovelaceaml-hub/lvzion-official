# Talk settings and Activity design review

Revision 1 is open for design approval. Open [the clickable preview](talk-settings-preview.html) locally. It uses fictional data, runs offline, and saves review choices in the browser. **Export review** selects a copy of the saved choices. Use **Before**, **Compare**, and **After** with the same page and fixture. The Before panes reconstruct the relevant current journeys from the Talk, Home, and notification screens. Navigation inside the preview is a small local stand-in for the shared LVZ frame.

| Review page | Design decision pending |
|---|---|
| Talk & threads | Find Talk settings alongside Threads and Saved. Compare single-pane phone navigation with a list and conversation side by side at 640 CSS pixels and up. Scope mute to the opened thread. |
| Talk settings | Compare per-space levels, the message-text preview control and its live example, and optional quiet hours. **For me** is the default level, message text is the chosen Talk preview, and quiet hours start off. The example suppresses ordinary posts at For me and all Talk alerts for a muted space. The time picker demonstrates an overnight window and validation. Time-zone and delivery behavior outside the example remain a separate implementation decision. |
| Home & Activity | Keep Needs you separate. Review the Activity row copy, All and For you filters, and direct links to a mention, reply, reaction or eligible notice. Reactions appear as quiet in-app Activity. |
| Saved | See a due reminder, clear it with Done, reopen the source message, or remove the saved item. Removing the last saved item reveals the empty state. |
| Notice & Got it | An addressed member can acknowledge a current notice. The member sees their own acknowledgment and the manager sees an aggregate. An author or manager outside the audience cannot acknowledge merely from view access. There are no recipient identities, percentages or public payloads in this flow. The preview includes a retry. Announcements owns the receipt and its access rules. [Announcements review](https://github.com/lovelaceaml-hub/lvzion-official/pull/249) |

Chrome exercised all five review pages at 320, 375, 390, 430, 640, 720, 820, 899, 900 and 1440 CSS pixels. The geometry checks covered After and Compare in light at 100% and dark at 200% text. Five WCAG-targeted axe scans passed on the 390-pixel After pages. The clickable checks covered keyboard entry and focus, level changes, preview opt-out, quiet-hours validation, separate thread state, Saved reminders, Activity, notice roles and retry, and review save, reload, export, and undo. The standalone file made zero external requests. Device sizes were emulated. Physical Duo geometry, assistive technology, and private cross-device review sync remain unverified.

Design approval covers only the named revision and selected pages. Runtime work, hosted migration and rollout have separate approval.
