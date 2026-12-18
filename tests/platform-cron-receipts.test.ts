import test from 'node:test';
import assert from 'node:assert/strict';
import {concertCronOutcome,cronOutcomeStatus,talkCronOutcome} from '../lib/cron-outcomes.ts';

test('outreach distinguishes no event, failure, partial work and a completed call',()=>{
 assert.equal(concertCronOutcome('closed',true,0),'succeeded');
 assert.equal(concertCronOutcome('unavailable',true,0),'failed');
 assert.equal(concertCronOutcome('ready',false,0),'partial');
 assert.equal(concertCronOutcome('ready',true,1),'partial');
 assert.equal(concertCronOutcome('ready',true,0),'succeeded');
});
test('uncleared Talk files are partial and surface as non-200',()=>{
 assert.equal(cronOutcomeStatus(talkCronOutcome(0)),200);
 assert.equal(cronOutcomeStatus(talkCronOutcome(1)),503);
 assert.equal(cronOutcomeStatus(talkCronOutcome(0,true)),503);
});
