'use client';
import {useState} from 'react';
import {FrameControls} from '../app-frame';
import {Bell,ChevronLeft,CornerDownRight,Heart,MessageCircle} from '../home-icons';
import {IconBox,Row,Tag} from '../ui-kit';
import {signInTo} from '../../lib/sign-in-return';
import {dayDivider,sameDay,timeOf} from '../../lib/talk/contract';
import {useActivity} from './use-activity';
import './activity.css';

const controls={
 title:'Talk',module:'talk',
 left:{label:'My Week',icon:'calendar' as const,href:'/members'},
 right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true},
};
const icons={mention:MessageCircle,reply:CornerDownRight,reaction:Heart,notice:Bell};
const when=(iso:string)=>sameDay(iso,new Date().toISOString())?timeOf(iso):dayDivider(iso);

export default function TalkActivity(){
 const [filter,setFilter]=useState<'all'|'for-you'>('all');
 const {state,refresh}=useActivity();
 const view=state.status==='ready'?state.view:null;
 const visible=view?.items.filter(item=>filter==='all'||item.kind!=='reaction')??[];
 return <main className="ui-main ui-narrow talk-activity">
  <FrameControls {...controls}/>
  <header className="ui-heading">
   <a className="talk-activity-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>Activity</h1>
  </header>
  {view?.talkAvailable&&<div className="ui-segmented" role="group" aria-label="Activity filter">
   <button type="button" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All</button>
   <button type="button" aria-pressed={filter==='for-you'} onClick={()=>setFilter('for-you')}>For you</button>
  </div>}
  {state.status==='loading'&&<p className="ui-notice" role="status">Loading activity…</p>}
  {state.status==='signed-out'&&<p className="ui-notice" role="status"><a href={signInTo('talk-activity')}>Sign in to see your activity</a></p>}
  {state.status==='denied'&&<p className="ui-notice" role="status">Activity is unavailable for this account.</p>}
  {state.status==='error'&&<div className="ui-notice" role="status">
   <p>Activity could not be loaded.</p>
   <button className="ui-button ui-button-secondary" type="button" onClick={()=>{void refresh();}}>Try again</button>
  </div>}
  {(state.status==='hidden'||view?.talkAvailable===false)&&<p className="ui-notice" role="status">
   Talk activity is unavailable right now. <a href="/talk">Open Talk</a>
  </p>}
  {view&&visible.length===0&&(view.talkAvailable||view.items.length>0)&&
   <p className="ui-notice" role="status">{filter==='all'?'No activity yet.':'Nothing for you right now.'}</p>}
  {visible.length>0&&<ul className="ui-list" aria-label="Activity" aria-live="polite">
   {visible.map(item=>{
    const Icon=icons[item.kind];
    return <li key={item.id}>
     <Row href={item.href} lead={<IconBox><Icon/></IconBox>} title={item.title}
      detail={item.scope+' · '+when(item.occurredAt)}
      end={item.kind==='notice'?<Tag>For you</Tag>:undefined}/>
    </li>;
   })}
  </ul>}
  {view?.hasMore&&<p className="talk-activity-limit">Showing the latest activity.</p>}
 </main>;
}
