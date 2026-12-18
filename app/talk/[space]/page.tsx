'use client';
import {use,useMemo} from 'react';
import {FrameControls} from '../../../components/app-frame';
import TalkConversation from '../../../components/talk/conversation';
import {ChevronLeft} from '../../../components/home-icons';
import {isUuid,spaceTitle} from '../../../lib/talk/contract';
import {EmptyState} from '../../../components/ui-kit';
import {MessageCircle} from '../../../components/home-icons';

/** One Talk space, full screen on the phone. */
export default function TalkSpacePage({params}:{params:Promise<{space:string}>}){
 const {space}=use(params);
 const controls=useMemo(()=>({title:'Talk',module:'talk',
  left:{label:'My Week',icon:'calendar' as const,href:'/members'},
  right:{label:'Talk',icon:'chat' as const,href:'/talk',active:true}}),[]);
 return <main className="ui-main ui-narrow talk-page">
  <FrameControls {...controls}/>
  {isUuid(space)?<TalkConversation spaceId={space} header={view=><header className="ui-heading talk-heading">
   <a className="talk-back" href="/talk"><ChevronLeft size={18}/>Talk</a>
   <h1>{spaceTitle(view.space.kind,view.space.name)}</h1>
   {view.space.kind==='unit'&&<p>{view.space.groupName}</p>}
   {view.space.kind==='department'&&<p>Worship Duty</p>}
  </header>}/>:<div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title="Conversation not found"><a href="/talk">Back to Talk</a></EmptyState></div>}
 </main>;
}
