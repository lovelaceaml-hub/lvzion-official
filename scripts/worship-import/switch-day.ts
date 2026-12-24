// Switch day helpers (docs/worship-duty/SWITCH-RUNBOOK.md). Pure, so the rehearsal test runs the same code as the scripts.
import type {NameMap,OldData} from './import-plan.ts';

export type SwitchMatch={id:string;version:number;name:string;state:string;memberId:string|null;held:number};
/** The settled match list as the import's name map. A name still open stays out, so the import reports it. */
export function matchNameMap(matches:readonly SwitchMatch[]):NameMap{
 return Object.fromEntries(matches.flatMap(m=>m.state==='confirmed'&&m.memberId?[[m.name,m.memberId]]:m.state==='skipped'?[[m.name,'skip']]:[]));
}
/** Everything the source holds for a date range, for worship_roster_hold_refresh. */
export function refreshPayload(source:OldData,from:string,to:string,dryRun:boolean){
 return{dryRun,from,to,services:source.services.filter(s=>s.date>=from&&s.date<=to).map(({date,time,label,worship,duties})=>({date,time,label,worship,duties}))};
}
