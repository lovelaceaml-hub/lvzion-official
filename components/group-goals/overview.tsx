'use client';
import {Section} from '../gospel-planning/shared';
import {BookOpen,CalendarDays,ChevronRight,Heart,MessageCircle,Plus,Target} from '../home-icons';
import {Hero,IconBox,Row,StatGrid,StatTile} from '../ui-kit';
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
  ...hub.care.filter(c=>c.status==='open'&&c.assigneeId===me.id).map(c=>({key:'c'+c.id,title:c.title,detail:'Care · assigned to you',tab:'care' as Tab,icon:<Heart size={20}/>})),
  ...hub.events.filter(e=>e.date>=data.today&&e.date<=soon&&!e.mine).map(e=>({key:'e'+e.id,title:'Answer: '+e.title,detail:dayLabel(e.date),tab:'calendar' as Tab,icon:<CalendarDays size={20}/>})),
 ];
 const pinned=data.posts.filter(p=>p.pinned).slice(0,2);
 const glance:[string,number|string,Tab][]=[
  ['Bible studies this week',week?.studies??0,'progress'],['Hours preaching this week',hours(week?.preachingMinutes??0),'progress'],
  ['Students studying',studying,'students'],['Baptized (on the list)',baptized,'students'],
  [active.length?'Goals reached (of '+active.length+')':'Goals reached',reached,'goals'],
  ['Open prayer and care',hub.care.filter(c=>c.status==='open').length,'care'],['Coming up',hub.events.filter(e=>e.date>=data.today).length,'calendar'],
 ];

 return <div className="gp-tab-body">
  {me.canLog&&<Hero className="gg-hero" tag="Today" title="Log your activity" titleId="gg-overview-log"
   detail="Every effort counts. Your group sees it and cheers you on."
   action={<button type="button" className="ui-button gg-hero-button" onClick={()=>open('progress')}><Plus size={20}/> Log activity</button>}/>}

  <StatGrid label="This week">
   <StatTile label="Studies" value={week?.studies??0} note="This week" onClick={()=>open('progress')}/>
   <StatTile label="Studying" value={studying} note="Students" tone="accent" onClick={()=>open('students')}/>
  </StatGrid>

  {pinned.length>0&&<Section title="Announcements">
   <ul className="ui-list">{pinned.map(p=><li key={p.id}><Row onClick={()=>open('talk')} lead={<IconBox><MessageCircle size={20}/></IconBox>}
    title={!p.body?'Picture or file':p.body.length>90?p.body.slice(0,90).trimEnd()+'…':p.body} detail={p.authorName??''}/></li>)}</ul>
  </Section>}

  <Section title="Your next steps" note="The coming week.">
   {myNext.length?<ul className="ui-list">{myNext.slice(0,6).map(n=><li key={n.key}><Row onClick={()=>open(n.tab)} lead={<IconBox>{n.icon}</IconBox>} title={n.title} detail={n.detail}/></li>)}</ul>
    :<p className="ui-hint">Nothing due. Well done!</p>}
  </Section>

  <Section title="Our group at a glance">
   <ul className="ui-list">{glance.map(([label,value,tab])=><li key={label}>
    <button type="button" className="ui-row gg-metric" onClick={()=>open(tab)}><span className="ui-icon-box gg-metric-count">{value}</span>
     <span className="ui-row-body"><strong>{label}</strong></span><ChevronRight size={18}/></button>
   </li>)}</ul>
  </Section>

  <Section title="Coming up">
   {nextEvents.length?<ul className="ui-list">{nextEvents.map(e=><li key={e.id}><Row onClick={()=>open('calendar')} lead={<IconBox><CalendarDays size={20}/></IconBox>}
    title={e.title} detail={dayLabel(e.date)+(e.startTime?' · '+timeLabel(e.startTime):'')+(e.going?' · '+e.going+' going':'')}/></li>)}</ul>
    :<p className="ui-hint">No events yet. Add one in Calendar.</p>}
  </Section>

  {active.length>0&&<Section title="Goals"><ul className="ui-list">{active.slice(0,4).map(g=><li key={g.id}>
   <Row onClick={()=>open('goals')} lead={<IconBox><Target size={20}/></IconBox>} title={g.title??metricInfo(g.metric).label} detail={g.progress+' of '+g.target+(g.progress>=g.target?' · Reached!':'')}/>
  </li>)}</ul></Section>}
 </div>;
}
