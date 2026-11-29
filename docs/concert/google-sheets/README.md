# Connect the private Google Sheet

The sheet has two tabs, each with its title on row 1, totals on rows 2 and 3 (COUNTIF formulas in A3:D3, sync time in E3), headings on row 4 and data from row 5.

| Tab | Columns |
| --- | --- |
| Attendance | Attendee, Member or guest, Party, Invited by, Group leader, Invitation, Registered · Pacific, Attendance, Checked in · Pacific |
| Invitations | Guest, Invited by, Relationship, First visit, VIP, Invited · Pacific, Invitation delivery, Registration, Attendance, Checked in · Pacific |

Invitation delivery is Emailed, Sending, Email failed or Personal link (no email given, the sender shares the link). Registration is Registered, Not registered or Withdrawn. A door scan or manual check-in fills Attendance on both tabs.

## Set up the receiver

1. Open the sheet under its owner account and select **Extensions → Apps Script** on a computer.
2. Replace the starter code with [Code.gs](Code.gs) and save.
3. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Authorize the script when Google asks. The spreadsheet keeps its private sharing settings.
4. Set the web app URL ending in `/exec` as `LVZ_CONCERT_SHEET_WEBHOOK` in the production environment, then redeploy.

LV Zion notifies the receiver after a registration, an invitation is created, resent or withdrawn, and after each check-in, undo or cancellation. The receiver fetches a two-minute signed snapshot from `https://lvz.app/api/concert/sheet-snapshot` (database function `concert_sheet_workbook`) and rewrites both tabs. It returns only success or failure. Keep the tab names and row 4 headings exactly as listed, or the receiver refuses to write.
