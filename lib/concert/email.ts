/** Ticket email text and HTML. Pure functions so they can be tested without sending mail. */
import {formatDate, formatTime, type PublicEvent} from './domain.ts';
import {concertCalendar, concertDisplayTitle, concertTimeLabel, concertVenueLines, isPeaceConcert, PEACE_CONCERT_TITLE_LINES} from './branding.ts';

export type TicketMail = {name: string; partySize: number; event: PublicEvent; ticketUrl: string};
const mailPaper = '#fffdf9';
const mailInk = '#10275b';
const mailLine = '#b8c5da';
const mailAction = '#263b63';
const mailGold = '#ab8960';
const mailSky = '#d7e5f7';
const mailLove = '#b72e50';

const escape = (s: string) => s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]!));

export function ticketSubject({event}: TicketMail) {
  return 'Your ticket: ' + concertDisplayTitle(event);
}

export function ticketText({name, partySize, event, ticketUrl}: TicketMail) {
  const when = concertTimeLabel(event);
  return [
    `Hi ${name},`, '',
    `You are registered for ${concertDisplayTitle(event)}.`,
    formatDate(event.date),
    event.doorsTime ? `Doors open ${formatTime(event.doorsTime)}. ${when}.` : `${when}.`,
    ...concertVenueLines(event.venue),
    `Party of ${partySize}`, '',
    'Show the QR code in this email at the door, or open your ticket here:',
    ticketUrl, '',
    'Save this email so your ticket is easy to find on the day.', '',
    'LV Zion',
  ].join('\n');
}

type EmailTicket = {name: string; url: string; qrCid: string; partySize?: number};

function emailHeader(event: PublicEvent) {
  if (!isPeaceConcert(event)) return escape(concertDisplayTitle(event));
  const [intro, love, peace] = PEACE_CONCERT_TITLE_LINES;
  return `<span style="font-size:16px;line-height:20px;font-weight:600">${escape(intro)}</span><br>
<span style="color:${mailLove};font-size:32px;line-height:36px;letter-spacing:-.6px">${escape(love)}</span><br>
<span style="color:${mailInk};font-size:23px;line-height:27px">${escape(peace)}</span>`;
}

function emailFrame(kicker: string, heading: string, rows: string) {
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(kicker)} · LV Zion</title></head>
<body style="margin:0;background:#edf2f9;color:${mailInk};font-family:Arial,Helvetica,sans-serif">
<table role="presentation" lang="en" dir="ltr" width="100%" cellpadding="0" cellspacing="0" bgcolor="#edf2f9"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" bgcolor="${mailPaper}" style="max-width:480px;table-layout:fixed;border:1px solid ${mailLine};border-radius:16px">
<tr><td align="center" bgcolor="${mailSky}" style="background:linear-gradient(170deg,${mailSky},#f7faff 55%,#fff0df);padding:16px 12px;border-bottom:1px solid ${mailLine};border-radius:15px 15px 0 0">
<p style="margin:0 0 7px;color:${mailAction};font-size:13px;line-height:18px;font-weight:700">${escape(kicker)}</p>
<h1 style="margin:0;color:${mailInk};font:700 24px/29px Arial,Helvetica,sans-serif;overflow-wrap:anywhere">${heading}</h1>
</td></tr>
${rows}
<tr><td align="center" bgcolor="${mailAction}" style="padding:12px;color:#fff7da;font-size:13px;border-radius:0 0 15px 15px">LV Zion</td></tr>
</table></td></tr></table></body></html>`;
}

function eventFacts(event: PublicEvent) {
  const time = concertTimeLabel(event);
  const when = event.doorsTime ? `${time} · Doors open ${formatTime(event.doorsTime)}` : time;
  const where = concertVenueLines(event.venue).map(escape).join('<br>');
  return `<tr><td align="center" style="padding:18px 16px;border-top:1px solid ${mailLine};font-size:15px;line-height:23px;color:${mailInk};overflow-wrap:anywhere">
<strong style="color:${mailInk}">${escape(formatDate(event.date))}</strong><br>${escape(when)}<br>${where}
</td></tr>`;
}

function actionLink(url: string, label: string) {
  return `<a href="${escape(url)}" style="display:inline-block;box-sizing:border-box;max-width:100%;overflow-wrap:anywhere;background:${mailAction};border:1px solid ${mailGold};color:#fff7da;text-decoration:underline;font-size:15px;font-weight:700;line-height:22px;padding:11px 20px;border-radius:10px">${escape(label)}</a>`;
}

function ticketRow({name, partySize, url, qrCid}: EmailTicket, group: boolean, event: PublicEvent) {
  return `<tr><td align="center" style="padding:0 10px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${mailPaper}" style="border:1px solid ${mailLine};border-radius:12px;table-layout:fixed">
<tr><td align="center" style="padding:14px 8px">
<h2 style="margin:0;color:${mailInk};font-size:22px;line-height:28px;overflow-wrap:anywhere">${escape(name)}</h2>
${partySize && partySize > 1 ? `<p style="margin:4px 0;color:#45536a;font-size:14px">Party of ${partySize}</p>` : ''}
${isPeaceConcert(event) ? `<p style="margin:4px 0;color:#36516b;font-size:14px;line-height:19px">${escape(concertDisplayTitle(event))}<br>${escape(formatDate(event.date))}</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" align="center" style="max-width:332px;margin:8px auto;table-layout:fixed"><tr>
<td align="center" bgcolor="#ffffff" style="padding:4px;border:1px solid ${mailLine};border-radius:8px">
<a href="${escape(url)}" style="display:block;color:${mailInk}"><img src="cid:${escape(qrCid)}" width="320" height="320" alt="${escape('Ticket QR code for '+name)}" style="display:block;width:100%;max-width:320px;height:auto;margin:0 auto;border:0;background:#fff;color:${mailInk}"></a>
</td></tr></table>
${actionLink(url, group ? 'Open ticket for '+name : 'Open my ticket')}
</td></tr></table></td></tr>`;
}

export type HostConfirmation = {name:string; email:string; additionalNames:string[]; statusUrl:string};
export function hostReceiptEmail(event: PublicEvent, name: string, statusUrl: string, delivery?: string) {
  const title = concertDisplayTitle(event);
  const date = formatDate(event.date);
  const time = concertTimeLabel(event);
  const venue = concertVenueLines(event.venue);
  const instructions = `Share the invitation with ${name}. They’ll get their own QR ticket when they register.`;
  return {
    text: [title, instructions, ...(delivery ? [delivery] : []), '', 'View and share invitation:', statusUrl, '', date, time, ...(event.doorsTime ? ['Doors open ' + formatTime(event.doorsTime)] : []), ...venue].join('\n'),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>Your concert invitation</title>
<style>
@media (prefers-color-scheme: dark) {
  .receipt-bg { background:#141925 !important; }
  .receipt-card { background:#202a3b !important; border-color:#414e65 !important; }
  .receipt-ink { color:#f3f6fc !important; }
  .receipt-muted { color:#c5cede !important; border-color:#414e65 !important; }
  .receipt-button { background:#bfd3fa !important; color:#142846 !important; }
}
</style></head>
<body class="receipt-bg" style="margin:0;background:#edf2f9;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" class="receipt-bg" width="100%" cellspacing="0" cellpadding="0" bgcolor="#edf2f9"><tr><td align="center" style="padding:16px 12px">
<table role="presentation" class="receipt-card" width="100%" cellspacing="0" cellpadding="0" bgcolor="#fffdf9" style="max-width:440px;table-layout:fixed;border:1px solid #c5cfdf;border-radius:14px">
<tr><td style="padding:20px">
<h1 class="receipt-ink" style="margin:0;color:#142846;font-size:22px;line-height:28px">${escape(title)}</h1>
<p class="receipt-ink" style="margin:12px 0 16px;color:#142846;font-size:16px;line-height:24px">${escape(instructions)}</p>
${delivery ? `<p class="receipt-muted" style="margin:0 0 16px;color:#43536d;font-size:15px;line-height:22px">${escape(delivery)}</p>` : ''}
<a class="receipt-button" href="${escape(statusUrl)}" style="display:block;padding:12px 10px;background:#263b63;color:#fffdf9;border-radius:8px;text-align:center;text-decoration:none;font-size:16px;font-weight:700;line-height:22px">View and share invitation</a>
</td></tr>
<tr><td class="receipt-muted" style="padding:14px 20px 17px;border-top:1px solid #c5cfdf;color:#43536d;font-size:15px;line-height:22px">
<strong>${escape(date)}</strong><br>${escape(time)}${event.doorsTime ? '<br>Doors open ' + escape(formatTime(event.doorsTime)) : ''}<br>${venue.map(escape).join('<br>')}
</td></tr></table></td></tr></table></body></html>`,
  };
}

export function ticketGroupHtml(event: PublicEvent, tickets: EmailTicket[], host?:HostConfirmation) {
  const calendar=concertCalendar(event);
  return emailFrame(host ? 'Your guest confirmed attendance' : tickets.length === 1 ? 'Admission ticket' : 'Admission tickets', emailHeader(event), `
${host ? `<tr><td align="center" style="padding:18px;overflow-wrap:anywhere"><strong>${escape(host.name)} confirmed attendance.</strong>
<p>${escape(host.email)}</p>${host.additionalNames.length ? '<p>With '+host.additionalNames.map(escape).join(', ')+'</p>' : ''}
<p>Your copies of the admission tickets are below. Each person has their own QR code.</p>
${actionLink(host.statusUrl,'View my invitation statuses')}</td></tr>` : ''}
<tr><td align="center" style="padding:16px;color:#182b48;font-size:15px;font-weight:700">Show ${tickets.length === 1 ? 'this QR code' : 'each attendee’s QR code'} at the door.</td></tr>
${tickets.map(ticket => ticketRow(ticket, tickets.length > 1, event)).join('')}
${eventFacts(event)}
${calendar ? '<tr><td align="center" style="padding:16px">Add to calendar · <a href="https://lvz.app'+calendar.apple+'">Apple Calendar</a> · <a href="'+escape(calendar.google)+'">Google Calendar</a></td></tr>' : ''}`);
}

export function ticketHtml({name, partySize, event, ticketUrl}: TicketMail, qrCid: string) {
  return ticketGroupHtml(event, [{name, partySize, url:ticketUrl, qrCid}]);
}

export function invitationHtml({event, name, sender, url}: {event: PublicEvent; name: string; sender: string; url: string}) {
  return emailFrame('You’re invited', emailHeader(event), `
<tr><td align="center" style="padding:20px 16px;color:${mailInk};font-size:16px;line-height:24px;overflow-wrap:anywhere">
<p style="margin:0 0 6px">Hi ${escape(name)},</p>
<p style="margin:0"><strong>${escape(sender)}</strong> invited you to the concert.</p>
</td></tr>${eventFacts(event)}
<tr><td align="center" style="padding:0 16px 22px">${actionLink(url, 'Open your invitation')}</td></tr>`);
}

export function concertVerificationHtml(code: string) {
  return emailFrame('Event Invitation and Registration', 'Verify your email', `
<tr><td align="center" style="padding:20px 16px;color:${mailInk};font-size:16px;line-height:24px;overflow-wrap:anywhere">
<p style="margin:0 0 10px">Enter this code in the concert registration window.</p>
<p style="display:inline-block;margin:0;padding:12px 16px;background:#e8eff8;border-radius:10px;color:${mailInk};font-size:27px;font-weight:700;letter-spacing:.12em">${escape(code)}</p>
<p style="margin:12px 0 0;color:#45536a;font-size:14px">It expires in 15 minutes. If you didn’t request a code, you can ignore this email.</p>
</td></tr>`);
}

export function guestRegisteredHtml(name: string) {
  return emailFrame('Event Invitation and Registration', 'Your guest registered', `
<tr><td align="center" style="padding:20px 16px;color:${mailInk};font-size:16px;line-height:24px;overflow-wrap:anywhere">
<strong>${escape(name)}</strong> registered through your concert invitation.
</td></tr>`);
}

export type OutreachLink = {name: string; url: string};

// Guest outreach emails (reminder, inviter nudge, thank-you) share one design that follows the event
// flyer: the supplied artwork as the hero, a coral ribbon, Georgia headings and a watercolor footer.
const ink = '#10275b', coral = '#f44168', gold = '#d49a2a', muted = '#5b6478', cream = '#f6f1ea', sky = '#eef5fb';
const serif = "Georgia,'Times New Roman',serif";
const sans = 'Arial,Helvetica,sans-serif';
const asset = (path: string) => 'https://lvz.app/concert/' + path;

const shortDate = (event: PublicEvent) => formatDate(event.date, {weekday: 'short', month: 'short', day: 'numeric'});
const streetLine = (event: PublicEvent) => {
  const lines = concertVenueLines(event.venue);
  return (lines[1] ?? lines[0]).replace(/,\s*[A-Z]{2}\s+\d{5}(-\d{4})?$/, '');
};

function outreachFrame({preheader, ribbon, greeting, title, body, event}: {preheader: string; ribbon: string; greeting: string; title: string; body: string; event: PublicEvent}) {
  const venue = concertVenueLines(event.venue);
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escape(ribbon)}</title></head>
<body style="margin:0;padding:0;background:${cream};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${cream}">${escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${cream}"><tr><td align="center" style="padding:14px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #eadfce;border-radius:18px;border-collapse:separate;overflow:hidden">
<tr><td style="padding:0;border-radius:18px 18px 0 0;overflow:hidden"><img src="${asset('email-artwork.jpg')}" width="600" alt="${escape(concertDisplayTitle(event))} · ${escape(formatDate(event.date))} · ${escape(concertTimeLabel(event))}" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:18px 18px 0 0"></td></tr>
<tr><td align="center" bgcolor="${coral}" style="padding:8px 14px;color:#ffffff;font:italic 17px/22px ${serif};letter-spacing:.3px">${escape(ribbon)}</td></tr>
<tr><td style="padding:20px 22px 4px;color:${ink};font:15px/23px ${sans}">
<h1 style="margin:0 0 8px;color:${ink};font:700 22px/28px ${serif}"><span style="color:${muted};font:italic 400 17px/28px ${serif}">${greeting}</span> ${title}</h1>
${body}
</td></tr>
<tr><td style="padding:10px 22px 18px">${eventCard(event)}</td></tr>
<tr><td style="padding:0;line-height:0"><img src="${asset('email-horizon.jpg')}" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>
<tr><td align="center" bgcolor="${ink}" style="padding:12px 16px;color:#dfe6f3;font:12px/18px ${sans};border-radius:0 0 18px 18px">
<strong style="color:#ffffff">${escape(venue[0] ?? 'World Mission Society Church of God')}</strong> &#183; LV Zion
</td></tr></table>
</td></tr></table></body></html>`;
}

function eventCard(event: PublicEvent) {
  const map = 'https://maps.google.com/?q=' + encodeURIComponent(event.venue);
  const row = (label: string, value: string, top: string) => `<tr><td width="62" style="padding:${top} 0 0 14px;color:${coral};font:700 11px/22px ${sans};letter-spacing:1.5px;text-transform:uppercase;white-space:nowrap;vertical-align:top">${label}</td><td style="padding:${top} 14px 0 6px;color:${ink};font:14px/22px ${sans}">${value}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${sky}" style="border-radius:12px;border-collapse:separate">
${row('When', `<strong>${escape(shortDate(event))}</strong> &#183; ${escape(concertTimeLabel(event).replace(/ Pacific$/, ''))}`, '10px')}
${row('Where', `<a href="${escape(map)}" style="color:${ink};text-decoration:underline">${escape(streetLine(event))}</a>`, '2px')}
<tr><td colspan="2" style="font-size:0;line-height:10px">&nbsp;</td></tr></table>`;
}

const heartDivider = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 10px"><tr>
<td width="45%" style="border-top:1px solid #f3b6c4;font-size:0;line-height:0">&nbsp;</td>
<td align="center" style="padding:0 8px;color:${coral};font:13px/1 ${sans};white-space:nowrap">&#9829;</td>
<td width="45%" style="border-top:1px solid #f3b6c4;font-size:0;line-height:0">&nbsp;</td></tr></table>`;

const para = (text: string) => `<p style="margin:0 0 8px">${text}</p>`;
const pill = (url: string, label: string, solid = true) => `<a href="${escape(url)}" style="display:inline-block;padding:${solid ? '11px 26px' : '6px 14px'};border-radius:999px;background:${solid ? coral : '#ffffff'};border:1.5px solid ${coral};color:${solid ? '#ffffff' : coral};font:700 ${solid ? 15 : 13}px/18px ${sans};text-decoration:none;white-space:nowrap">${escape(label)}</a>`;

function personRows(heading: string, items: OutreachLink[], label: string) {
  return `<p style="margin:0 0 2px;color:${muted};font:700 11px/16px ${sans};letter-spacing:1.5px;text-transform:uppercase">${heading}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0 6px">
${items.map(item => `<tr><td style="padding:7px 12px;border:1px solid #eadfce;border-right:0;border-radius:10px 0 0 10px;background:#fffdf9;color:${ink};font:700 15px/20px ${sans};overflow-wrap:anywhere">${escape(item.name)}</td>
<td align="right" style="padding:6px 8px;border:1px solid #eadfce;border-left:0;border-radius:0 10px 10px 0;background:#fffdf9;width:1%;white-space:nowrap">${pill(item.url, label, false)}</td></tr>`).join('')}
</table>`;
}

/** The reminder goes out the day before; its catch-up run lands on the concert day itself. */
export type ReminderDay = 'tomorrow' | 'today';

export function reminderSubject(event: PublicEvent, day: ReminderDay = 'tomorrow') {
  return `See you ${day} · ` + concertDisplayTitle(event);
}
export function reminderText(event: PublicEvent, name: string, tickets: OutreachLink[], day: ReminderDay = 'tomorrow') {
  return [`Dear ${name},`, '', `We look forward to welcoming you ${day} to ${concertDisplayTitle(event)}.`,
    formatDate(event.date), concertTimeLabel(event), ...concertVenueLines(event.venue), '',
    tickets.length > 1 ? 'Please show each person’s QR ticket at the door:' : 'Please show your QR ticket at the door:',
    ...tickets.map(t => `${t.name}: ${t.url}`), '', 'LV Zion'].join('\n');
}
export function reminderHtml(event: PublicEvent, name: string, tickets: OutreachLink[], day: ReminderDay = 'tomorrow') {
  return outreachFrame({event, ribbon: `See you ${day}`, preheader: `Your tickets for ${day} are inside.`,
    greeting: `Dear ${escape(name)},`, title: 'we look forward to welcoming you.',
    body: para('Your seats are reserved for an evening of heartfelt messages, uplifting music and inspiring performances.') + heartDivider +
      personRows(tickets.length > 1 ? 'Your tickets' : 'Your ticket', tickets, 'Open ticket') +
      `<p style="margin:2px 0 0;color:${muted};font:13px/19px ${sans}">Show ${tickets.length > 1 ? 'each person’s' : 'your'} QR code at the door.</p>`});
}

export function nudgeSubject(count: number) {
  return count === 1 ? 'Your concert guest hasn’t registered yet' : `${count} of your concert guests haven’t registered yet`;
}
export function nudgeText(event: PublicEvent, name: string, invitations: OutreachLink[]) {
  return [`Dear ${name},`, '', `${concertDisplayTitle(event)} is ${formatDate(event.date)}.`,
    'These guests you invited haven’t registered yet. A personal note from you with their invitation link can help:',
    ...invitations.map(i => `${i.name}: ${i.url}`), '', 'Each link already has their name filled in, so registering takes about a minute.', '', 'LV Zion'].join('\n');
}
export function nudgeHtml(event: PublicEvent, name: string, invitations: OutreachLink[]) {
  const one = invitations.length === 1;
  return outreachFrame({event, ribbon: 'Your invitations', preheader: `${invitations.length} of your guests can still register for Sunday.`,
    greeting: `Dear ${escape(name)},`, title: one ? 'a seat is waiting for your guest.' : 'seats are waiting for your guests.',
    body: para(`${one ? 'This guest' : 'These guests'} you invited ${one ? 'hasn’t' : 'haven’t'} registered yet. A personal note from you with ${one ? 'the' : 'their'} link can make all the difference.`) +
      heartDivider + personRows(one ? 'Your guest' : 'Your guests', invitations, 'Invitation link') +
      `<p style="margin:2px 0 0;color:${muted};font:italic 13px/19px ${serif}">Their names are already filled in, so it takes a minute.</p>`});
}

/** Second nudge (Anthony, 2026-12-03): goes out two days before the concert. */
export function secondNudgeSubject() {
  return 'Sunday is almost here: your guests can still register';
}
const comingDay = (event: PublicEvent) => `this ${formatDate(event.date, {weekday: 'long', month: 'short', day: 'numeric'})}, at ${formatTime(event.startTime)}`;
export function secondNudgeText(event: PublicEvent, name: string, invitations: OutreachLink[]) {
  const one = invitations.length === 1;
  return [`Dear ${name},`, '', `${concertDisplayTitle(event)} is ${comingDay(event)}. ${one ? 'This guest' : 'These guests'} you invited ${one ? 'hasn’t' : 'haven’t'} registered yet:`,
    ...invitations.map(i => `${i.name}: ${i.url}`), '',
    `A quick text or call from you today with ${one ? 'the' : 'their'} link is the best way to save ${one ? 'a' : 'their'} seat. ${one ? 'Their name is' : 'Their names are'} already filled in, so it takes about a minute. If someone can’t make it, there’s nothing you need to do.`,
    '', 'LV Zion'].join('\n');
}
export function secondNudgeHtml(event: PublicEvent, name: string, invitations: OutreachLink[]) {
  const one = invitations.length === 1;
  return outreachFrame({event, ribbon: 'Your invitations', preheader: `${one ? 'Your guest' : 'Your guests'} can still register for ${formatDate(event.date, {weekday: 'long'})}.`,
    greeting: `Dear ${escape(name)},`, title: `${escape(concertDisplayTitle(event))} is ${escape(comingDay(event))}.`,
    body: para(`${one ? 'This guest' : 'These guests'} you invited ${one ? 'hasn’t' : 'haven’t'} registered yet. A quick text or call from you today with ${one ? 'the' : 'their'} link is the best way to save ${one ? 'a' : 'their'} seat.`) +
      heartDivider + personRows(one ? 'Your guest' : 'Your guests', invitations, 'Invitation link') +
      `<p style="margin:2px 0 0;color:${muted};font:italic 13px/19px ${serif}">${one ? 'Their name is' : 'Their names are'} already filled in, so it takes about a minute. If someone can’t make it, there’s nothing you need to do.</p>`});
}

export function thankYouSubject() {
  return 'Thank you for joining us';
}
export function thankYouText(event: PublicEvent, name: string, surveyUrl: string) {
  return [`Dear ${name},`, '', `Thank you for coming to ${concertDisplayTitle(event)}. It was a joy to welcome you.`, '',
    'Would you share how it went? The short survey takes about a minute, and you can tell us if you’d like to hear about future events:',
    surveyUrl, '', 'LV Zion'].join('\n');
}
export function thankYouHtml(event: PublicEvent, name: string, surveyUrl: string) {
  const star = (n: number) => `<a href="${escape(surveyUrl + '?rating=' + n)}" title="${n} of 5" style="display:inline-block;padding:0 3px;color:${gold};font:30px/34px ${sans};text-decoration:none">&#9733;</a>`;
  return outreachFrame({event, ribbon: 'Thank you for joining us', preheader: 'One minute to tell us how the evening was for you.',
    greeting: `Dear ${escape(name)},`, title: 'thank you for sharing this evening with us.',
    body: para('We hope the messages and music filled your heart with Mother’s love and peace.') + heartDivider +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#fff8ea" style="border:1px solid #f1dfb8;border-radius:14px;border-collapse:separate"><tr><td align="center" style="padding:12px 12px 14px">
<p style="margin:0;color:${ink};font:700 18px/24px ${serif}">How was your experience?</p>
<div style="margin:2px 0 8px">${[1, 2, 3, 4, 5].map(star).join('')}</div>
${pill(surveyUrl, 'Share your experience')}
<p style="margin:8px 0 0;color:${muted};font:12px/18px ${sans}">About a minute. You can also opt in to future events.</p>
</td></tr></table>`});
}
