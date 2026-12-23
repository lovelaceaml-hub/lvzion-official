'use client';
/**
 * Group Goals pieces: progress bars, reaction buttons and the command type. Layout pieces (Sheet,
 * Section, Empty, CardAction) are shared with Gospel Planning; styles in group-goals.css.
 */
import type {AnyInput,AnyOp,FullWorkspace,Reactions as ReactionCounts,Totals} from '../../lib/group-goals/contract';
import {hours,percent} from '../../lib/group-goals/contract';
import {Heart} from '../home-icons';

/** Sends one command; resolves true when saved. `quiet` skips the busy state and success notice (reactions). */
export type Send=<O extends AnyOp>(op:O,input:AnyInput<O>,quiet?:boolean)=>Promise<boolean>;
export type Tab='overview'|'progress'|'goals'|'students'|'care'|'calendar'|'talk'|'plan'|'roles';
export type Props={data:FullWorkspace;send:Send;busy:boolean;go?:(tab:Tab)=>void};
/** Name of a group member from the loaded list. */

export function ProgressBar({progress,target,label}:{progress:number;target:number;label:string}){
 const pct=percent(progress,target),done=progress>=target;
 return <div className="gg-bar" data-done={done?'true':undefined}>
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(progress,target)} aria-valuetext={progress+' of '+target}>
   <span style={{width:pct+'%'}}/>
  </div>
  <small>{done?'Reached!':pct+'%'}</small>
 </div>;
}

/** Heart and Amen buttons. Each member may give each once; tapping again takes it back. */
export function Reactions({type,id,reactions,send,label}:{type:'log';id:string;reactions:ReactionCounts;send:Send;label:string}){
 const toggle=(kind:'heart'|'amen')=>{void send('react',{targetType:type,targetId:id,kind,on:!reactions.mine.includes(kind)},true);};
 return <div className="gg-reactions" role="group" aria-label={'Encourage '+label}>
  <button type="button" aria-pressed={reactions.mine.includes('heart')} onClick={()=>toggle('heart')} aria-label={'Heart, '+reactions.heart}>
   <Heart size={16}/><span>{reactions.heart||''}</span></button>
  <button type="button" aria-pressed={reactions.mine.includes('amen')} onClick={()=>toggle('amen')} aria-label={'Amen, '+reactions.amen}>
   <span aria-hidden="true">Amen</span><span>{reactions.amen||''}</span></button>
 </div>;
}

/** Five figures in a row: times, hours, people, studies, fruits. */
export function TotalsRow({totals,label}:{totals:Totals;label:string}){
 const cells:[string,string|number][]=[['Times out',totals.preachingTimes],['Hours',hours(totals.preachingMinutes)],['People',totals.peoplePreached],['Studies',totals.studies],['Fruits',totals.fruits]];
 // A row of five zeros says less than one short line.
 if(!totals.preachingTimes&&!totals.preachingMinutes&&!totals.peoplePreached&&!totals.studies&&!totals.fruits)return <p className="gg-fine" aria-label={label}>Nothing logged yet</p>;
 return <dl className="gg-totals" aria-label={label}>{cells.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function whenPosted(iso:string,now=new Date()):string{
 const at=new Date(iso),mins=Math.round((now.getTime()-at.getTime())/60000);
 if(mins<1)return 'Just now';if(mins<60)return mins+' min ago';if(mins<24*60)return Math.round(mins/60)+' h ago';
 return new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric'}).format(at);
}
