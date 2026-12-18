# Our Group prayer replies v1

Design review pending. This prototype uses fictional data and runs offline. It compares the prayer cards in the Care tab from the repository baseline at `10686c3` with a proposed reply interaction. The comparison is an excerpt of the existing flow.

Open `our-group-prayer-replies-v1.html` in a browser. Choose **Before**, **Compare**, or **After**. In After, open **1 reply** or **Reply**, post a reply, then use **Done** to repeat on an answered prayer. **Praying** and the author's **Answered** and **Reopen** controls are represented in both variants.

| Review item | Proposed behavior |
|---|---|
| Prayer card | Add a reply action beside Praying on group-visible prayers. Show only the visible reply count. |
| Thread and composer | Use an inline thread on a small phone and two panes from 640 CSS pixels in After. Keep the compact comparison columns self-contained. |
| Answered prayer | Continue replying under Done, per the confirmed product decision. |
| Access | A leaders-only prayer can still be shown to its authorized viewer, without reply controls. A hidden reply is excluded from the thread and count. A hidden prayer or lost group access clears the open thread and draft. |
| Recovery | Keep a draft after a simulated transient error. Confirm a successful post in the thread. |

The Scenario picker demonstrates these states in the same matched fixtures. Its access behavior is simulated. A production integration must use current permissions from the prayer-specific backend and keep replies in Our Group. The prototype contains no account, notification, Talk feed, or production integration.

Chrome checks covered 320 × 568, Duo outer 466 × 678, Duo inner 669 × 951, both sideways sizes, desktop, and a reduced-height viewport for keyboard clearance. Keyboard tests covered opening the thread, Escape and focus return, typing, tabbing and posting. Also checked 200% text in dark mode, hidden content, lost access during posting, retry, and posting to answered prayers. Actual Duo hardware, Safari, and the native keyboard remain for design acceptance.

Use this file revision and page name when recording approval or requesting an adjustment. This is a local review with no feedback sync.
