'use client';
import {Section} from './kit';
import {BookOpen,CalendarDays,ChevronRight,Heart,MessageCircle,Plus,Target} from '../home-icons';
import {IconBox,Row} from '../ui-kit';
import {dayLabel,hours,metricInfo,timeLabel} from '../../lib/group-goals/contract';
import type {Props,Tab} from './shared';

export default function Overview({data,go}:Props){
 const hub=data.hub,me=data.me,open=(t:Tab)=>go?.(t);
 const week=data.group?.week,studying=hub.students.filter(s=>s.stage==='studying'||s.stage==='preparing').length;
 const baptized=hub.students.filter(s=>s.stage==='baptized').length;
 const active=data.goals.filter(g=>g.status==='active'),reached=active.filter(g=>g.progress>=g.target).length;
 const soon=new Date(Date.parse(data.today+'T12:00:00Z')+7*864e5).toISOString().slice(0,10);
 const nextEvents=hub.events.filter(e=>e.date>=data.today).slice(0,3);
 const myNext=[
  ...hub.students.filter(s=>s.mine&&s.nextOn&&s.nextOn<=soon).map(s=>({key:'s'+s.id,title:s.nextStep??'Next step',detail:s.name+' · '+dayLabel(s.nextOn!),tab:'students' as Tab,icon:<BookOpen size={20}/>})),
  ...hub.care.filter(c=>c.status==='open'&&c.assigneeId===me.id).map(c=>({key:'c'+c.id,title:c.title,detail:'Assigned follow-up',tab:'care' as Tab,icon:<Heart size={20}/>})),
  ...hub.events.filter(e=>e.date>=data.today&&e.date<=soon&&!e.mine).map(e=>({key:'e'+e.id,title:'Answer: '+e.title,detail:dayLabel(e.date),tab:'calendar' as Tab,icon:<CalendarDays size={20}/>})),
 ];
 const pinned=data.posts.filter(p=>p.pinned).slice(0,2);
 const glance:[string,number|string,Tab][]=[
  ['Bible studies this week',week?.studies??0,'progress'],['Hours preaching this week',hours(week?.preachingMinutes??0),'progress'],
  ['Students studying',studying,'students'],['Baptized students',baptized,'students'],
  ['Goals reached',active.length?reached+' of '+active.length:reached,'goals'],
  ['Open prayers and follow-ups',hub.care.filter(c=>c.status==='open').length,'care'],['Upcoming events',hub.events.filter(e=>e.date>=data.today).length,'calendar'],
 ];

 return <div className="gg-stack">
  {me.canLog&&<div className="gg-actions">
   <button type="button" className="ui-button" onClick={()=>open('progress')}><Plus size={18}/>Log activity</button>
  </div>}

  {pinned.length>0&&<Section title="Pinned on the board">
   <ul className="ui-list">{pinned.map(p=><li key={p.id}><Row onClick={()=>open('talk')} lead={<IconBox><MessageCircle size={20}/></IconBox>}
    title={!p.body?'Picture or file':p.body.length>90?p.body.slice(0,90).trimEnd()+'…':p.body} detail={p.authorName??''}/></li>)}</ul>
  </Section>}

  <Section title="Your next 7 days">
   {myNext.length?<ul className="ui-list">{myNext.slice(0,6).map(n=><li key={n.key}><Row onClick={()=>open(n.tab)} lead={<IconBox>{n.icon}</IconBox>} title={n.title} detail={n.detail}/></li>)}</ul>
    :<p className="ui-hint">Nothing due.</p>}
  </Section>

  <Section title="Group totals">
   <ul className="ui-list">{glance.map(([label,value,tab])=><li key={label}>
    <button type="button" className="ui-row gg-metric" onClick={()=>open(tab)}><span className="ui-row-body">{label}</span>
     <strong className="gg-metric-count">{value}</strong><ChevronRight size={16} aria-hidden="true"/></button>
   </li>)}</ul>
  </Section>

  <Section title="Coming up">
   {nextEvents.length?<ul className="ui-list">{nextEvents.map(e=><li key={e.id}><Row onClick={()=>open('calendar')} lead={<IconBox><CalendarDays size={20}/></IconBox>}
    title={e.title} detail={dayLabel(e.date)+(e.startTime?' · '+timeLabel(e.startTime):'')+(e.going?' · '+e.going+' going':'')}/></li>)}</ul>
    :<p className="ui-hint">No upcoming events.</p>}
  </Section>

  {active.length>0&&<Section title="Goals"><ul className="ui-list">{active.slice(0,4).map(g=><li key={g.id}>
   <Row onClick={()=>open('goals')} lead={<IconBox><Target size={20}/></IconBox>} title={g.title??metricInfo(g.metric).label} detail={g.progress+' of '+g.target+(g.progress>=g.target?' · Reached!':'')}/>
  </li>)}</ul></Section>}
 </div>;
}
