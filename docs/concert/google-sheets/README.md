# Connect the private Google Sheet

The sheet has six tabs and follows the OM workbook layout in the concert colors: a navy title bar, a cream summary band, magenta headings on row 4 and data from row 5.

| Tab | What it shows |
| --- | --- |
| Overview | Tiles for registered, arrived, members, guests, VIPs, invitations and awaiting RSVP; arrival by type; invitation status; registrations by day and top inviters, with charts. All formulas over the other two tabs. |
| Attendance | Arrived (check box), Attendee, Member or guest, VIP, Party, Invited by, Group leader, Invitation, Registered · Pacific, Checked in · Pacific |
| Invitations | Arrived (check box), Guest, Invited by, Relationship, First visit, VIP, Invited · Pacific, Invitation delivery, Registration, Checked in · Pacific |
| At the door | Expected, arrived, still to come and VIPs to come; everyone sorted with not-yet-arrived first and VIPs on top; usher notes; arrivals in 15-minute blocks from 3:30 to 6:15 PM on December 6 with a running total. Formulas only. |
| Follow-up | Guests who came (with first visit and notes), registered but did not come, and invited but never registered. Formulas only; final after the concert. |
| Usher notes | The one tab people type in: pick an attendee from the list and add a note. Notes show on Attendance (column K) and At the door and survive every sync. One line per person. |

The Arrived box is ticked by the app when a ticket is scanned or checked in from the guest list, and cleared on undo. Ticking it by hand in the sheet does not check anyone in and is overwritten at the next sync, so door staff use the scanner or the guest list. Guest rows are rose, VIPs carry a gold star badge, and arrived rows turn gray italic. On Invitations, Registered is green, Email failed is red and first-time visitors are magenta.

Invitation delivery is Emailed, Sending, Email failed or Personal link (no email given, the sender shares the link). Registration is Registered, Not registered or Withdrawn.

## Set up the receiver

1. Open the sheet under its owner account and select **Extensions → Apps Script** on a computer.
2. Replace the starter code with [Code.gs](Code.gs) and save.
3. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Authorize the script when Google asks. The spreadsheet keeps its private sharing settings.
4. Set the web app URL ending in `/exec` as `LVZ_CONCERT_SHEET_WEBHOOK` in the production environment, then redeploy.

LV Zion notifies the receiver after a registration, an invitation is created, resent or withdrawn, and after each check-in, undo or cancellation. The receiver fetches a two-minute signed snapshot from `https://lvz.app/api/concert/sheet-snapshot` (database function `concert_sheet_workbook`) and rewrites the Attendance and Invitations tabs, then stamps F2 on every tab. It returns only success or failure. Keep the tab names and row 4 headings exactly as listed, or the receiver refuses to write. To change the script, paste the new Code.gs into the receiver project and use Deploy, Manage deployments, Edit, New version so the web address stays the same.

## Daily summary email

The receiver project also sends a summary to its owner at about 8 PM Pacific each day until December 7: totals, new registrations and new invitations from the last 24 hours, and a link to the sheet. The trigger was created on November 29, 2026 by `installDailySummary`; the sheet ID is kept in the script's properties (set by each sync), not in Git. To stop the email early, delete the dailySummary trigger on the project's Triggers page.
