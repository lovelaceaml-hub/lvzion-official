export type CronOutcome='succeeded'|'partial'|'failed';

export function concertCronOutcome(event:string,claimingExhausted:boolean,failed:number):CronOutcome{
 if(event==='unavailable')return 'failed';
 if(event==='closed')return 'succeeded';
 if(event!=='ready')return 'failed';
 return !claimingExhausted||failed>0?'partial':'succeeded';
}

export function talkCronOutcome(filesWaiting:number,mayHaveMore=false):CronOutcome{
 return filesWaiting>0||mayHaveMore?'partial':'succeeded';
}

export function cronOutcomeStatus(outcome:CronOutcome):200|503{
 return outcome==='succeeded'?200:503;
}
