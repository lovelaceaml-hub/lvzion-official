# Our Group prayer contributors v3

Open `our-group-prayer-contributors-v3.html`. **Before** shows the v2 daily count panel. **After** retains the count and group totals and adds Contributors under Daily history. The fictional group member is the default scenario. Open **Log prayers**, then **Contributors**, then a name.

- Both eligible members and eligible group leaders see the names, total prayers, active days and dated counts for a group-visible topic. Sort by name. The only editor remains the signed-in person's own count control.
- The count field tells members that their group can see their name and prayer counts before they save. This disclosure is associated with the numeric input for assistive technology.
- A unit appointment by itself does not grant access to this group's shared topic. A separately eligible group member who is also a unit leader has the same view as other members. Group access and private-topic rules stay separate. Hidden topics, other groups and revoked access show no named rows.
- The named list loads only when opened. Closing it, switching topic, changing access, or saving your count clears the previous result. An expired response shows Reload contributors. Reload rechecks the current group and topic and holds no previous named rows. Fixture timings are for review only.

## Decision and release status

The approved direction is to show named counts to everyone who can view the group-visible prayer. V3 places the read-only breakdown under Daily history and shows the sharing notice before saving a personal count. Publication of this preview is authorized. Live implementation, enablement and release require separate authorization.

## Interface handoff

The preview needs one read-only result for a selected Care topic. Each contributor row needs their member display name, total prayers, distinct positive-count days, and date/count pairs by Las Vegas date. Keep it scoped to the existing topic permission and group context. Fetch it separately when the disclosure opens, clear it when that context changes, and ignore late results from earlier requests. Writes continue through the caller's existing own-count action. This is a UI data sketch. It does not establish an RPC name, a session timeout, or authorization behavior on the backend.

## Review evidence

The 390px captures use the same topic and group-member role before and after. The fixture has 3 personal prayers and 10 group prayers across three Las Vegas dates. The separate 7-prayer contributor appears second because names are alphabetical. Chrome verified the member and leader views, pre-save disclosure, read-only rows, self edits, no unit-only or cross-group access, hidden and private topics, late revocation, expired responses, keyboard, 200% text, and both Duo layouts in emulation. Safari and physical Duo remain open. The HTML is offline and uses fictional data.

V1 and v2 remain separate. Production implementation and release are outside this preview.
