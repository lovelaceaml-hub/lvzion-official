import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackRating} from '../../lib/concert/feedback-options.ts';
import {reminderDay} from '../../lib/concert/outreach-schedule.ts';
import {nudgeHtml, nudgeSubject, secondNudgeHtml, secondNudgeSubject, secondNudgeText, reminderHtml, reminderSubject, reminderText, thankYouHtml, thankYouText} from '../../lib/concert/email.ts';

const at = (iso: string) => new Date(iso);
const event = {title: 'The Words of Mother’s Love', date: '2026-12-06', startTime: '16:30', doorsTime: null,
  venue: 'Fictional Hall, 1 Example Ave, Las Vegas, NV 89100', details: '', program: []};

test('a reminder names the concert day by the Pacific calendar', () => {
  assert.equal(reminderDay('2026-12-06', at('2026-12-03T17:00:00Z')), 'this Sunday');
  assert.equal(reminderDay('2026-12-06', at('2026-12-05T17:00:00Z')), 'tomorrow');
  // 4:10 PM Pacific on Dec 5 is already Dec 6 in UTC.
  assert.equal(reminderDay('2026-12-06', at('2026-12-06T00:10:00Z')), 'tomorrow');
  assert.equal(reminderDay('2026-12-06', at('2026-12-06T17:00:00Z')), 'today');
  assert.equal(reminderSubject(event, 'this Sunday'), 'See you this Sunday · The Words of Mother’s Love That Bring Peace');
});

test('outreach emails escape names and carry their links', () => {
  const reminder = reminderHtml(event, '<Pat>', [{name: 'Pat', url: 'https://lvz.app/concert/ticket/x'}, {name: 'Lee', url: 'https://lvz.app/concert/ticket/y'}]);
  assert.match(reminder, /Dear &lt;Pat&gt;,/);
  assert.match(reminder, />Lee</);
  assert.match(reminder, /Your tickets/);
  assert.match(reminder, /email-artwork\.jpg/);
  assert.equal(reminderSubject(event), 'See you tomorrow · The Words of Mother’s Love That Bring Peace');
  // The catch-up run on the concert day says today, never tomorrow.
  assert.equal(reminderSubject(event, 'today'), 'See you today · The Words of Mother’s Love That Bring Peace');
  const sameDay = reminderHtml(event, 'Pat', [{name: 'Pat', url: 'https://lvz.app/concert/ticket/x'}], 'today');
  assert.match(sameDay, /See you today/);
  assert.doesNotMatch(sameDay, /tomorrow/);
  assert.match(reminderText(event, 'Pat', [{name: 'Pat', url: 'https://lvz.app/concert/ticket/x'}], 'today'), /welcoming you today to/);
  assert.equal(nudgeSubject(1), 'Your concert guest hasn’t registered yet');
  assert.equal(nudgeSubject(3), '3 of your concert guests haven’t registered yet');
  assert.match(nudgeHtml(event, 'Sam', [{name: 'Jo', url: 'https://lvz.app/concert/invitation/z'}]), />Jo</);
  const thanks = thankYouHtml(event, 'Jo', 'https://lvz.app/concert/feedback/t');
  assert.match(thanks, /Share your experience/);
  assert.match(thanks, /feedback\/t\?rating=5/);
  assert.match(thankYouText(event, 'Jo', 'https://lvz.app/concert/feedback/t'), /future events/);
});

test('second nudge names the coming day and lists each guest link', () => {
  const guests = [{name: 'Jo', url: 'https://lvz.app/concert/invitation/z'}, {name: '<Lee>', url: 'https://lvz.app/concert/invitation/y'}];
  const friday = {...event, date: '2027-01-08'};
  assert.match(secondNudgeSubject(friday), /^Friday is almost here/);
  assert.match(nudgeHtml(friday, 'Sam', guests), /register for Friday/);
  assert.equal(secondNudgeSubject(event), 'Sunday is almost here: your guests can still register');
  const text = secondNudgeText(event, 'Sam', guests);
  assert.match(text, /is this Sunday, Dec 6, at 4:30 PM\. These guests you invited haven’t registered yet:/);
  assert.match(text, /Jo: https:\/\/lvz\.app\/concert\/invitation\/z/);
  assert.match(text, /nothing you need to do/);
  const html = secondNudgeHtml(event, '<Sam>', guests);
  assert.match(html, /Dear &lt;Sam&gt;,/);
  assert.match(html, />&lt;Lee&gt;</);
  assert.match(html, /invitation\/y/);
  assert.match(secondNudgeText(event, 'Sam', guests.slice(0, 1)), /This guest you invited hasn’t registered yet/);
});

test('survey rating accepts one star value from an email link or a submitted form', () => {
  for (const rating of [1, 2, 3, 4, 5]) {
    assert.equal(feedbackRating(rating), rating);
    assert.equal(feedbackRating(String(rating)), rating);
  }
  for (const invalid of [null, undefined, '', true, [1], ['5'], 0, 6, 1.5]) {
    assert.equal(feedbackRating(invalid), undefined);
  }
});
