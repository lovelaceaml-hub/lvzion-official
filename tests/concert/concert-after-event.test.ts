import test from'node:test';
import assert from'node:assert/strict';
import{readFileSync,existsSync}from'node:fs';
import{afterConcert,concertIsOver}from'../../lib/concert/after-event.ts';

test('a concert is over from the Las Vegas day after its date',()=>{
 assert.equal(concertIsOver('2026-12-06','2026-12-05'),false);
 assert.equal(concertIsOver('2026-12-06','2026-12-06'),false);
 assert.equal(concertIsOver('2026-12-06','2026-12-07'),true);
 assert.equal(concertIsOver('2026-12-06','2027-01-01'),true);
});

test('after-concert wording thanks guests and says registration is closed',()=>{
 const body=afterConcert.body('Sunday, December 6, 2026');
 assert.match(afterConcert.heading,/Thank you/);
 assert.match(body,/December 6/);assert.match(body,/registration is closed/);
 assert.doesNotMatch(body+afterConcert.heading+afterConcert.banner,/—/);
});

test('public concert pages stop registration and keep ticket recovery once the concert is over',()=>{
 const page=readFileSync('components/concert/rsvp-page.tsx','utf8');
 assert.match(page,/const canRegister = open && !full && !over;/);
 assert.match(page,/!canRegister && eventId .*recoveryOnly ended=\{over\}/);
 assert.match(readFileSync('components/concert/motion-invitation.tsx','utf8'),/over \? <div className="ml-countdown">/);
});

test('app icons and the concert link preview come from existing brand assets',()=>{
 for(const file of ['app/icon.png','app/apple-icon.png','app/favicon.ico','app/concert/opengraph-image.jpg','app/concert/opengraph-image.alt.txt'])assert.ok(existsSync(file),file);
 assert.deepEqual(readFileSync('app/icon.png'),readFileSync('public/icons/lvz-512.png'));
 assert.deepEqual(readFileSync('app/concert/opengraph-image.jpg'),readFileSync('public/concert/email-artwork.jpg'));
 const layout=readFileSync('app/concert/layout.tsx','utf8');
 assert.match(layout,/openGraph/);assert.match(layout,/description/);
 assert.match(readFileSync('app/layout.jsx','utf8'),/metadataBase:new URL\('https:\/\/lvz\.app'\)/);
});
