'use client';
import {useState} from 'react';
import {Segmented} from '../ui-kit';
import TalkConversation from '../talk/conversation';
import {useInbox} from '../talk/inbox';
import type {Props} from './shared';

/**
 * Our Group's Talk tab: the group's board and the unit chats the member can read, on the shared Talk
 * conversation (docs/talk/README.md). The same spaces open from the header's Talk button.
 */
export default function Talk({data}:Props){
 const {inbox,error}=useInbox(data.me.groupId);
 const spaces=inbox?.spaces??[];
 const [chosen,setChosen]=useState('');
 const current=spaces.find(s=>s.id===chosen)??spaces.find(s=>s.kind==='group')??spaces[0];
 if(!current)return <div className="gp-tab-body"><div className="talk-empty-box"><p>{error?error.text:inbox?'No conversation is open to you in this group.':'Opening the conversation…'}</p></div></div>;
 const label=(s:typeof current)=>(s.kind==='group'?'Group':s.name)+(s.unread>0&&s.id!==current.id?' ('+s.unread+')':'');
 return <div className="gp-tab-body gg-talk">
  {spaces.length>1&&<Segmented label="Conversation" value={current.id} onChange={setChosen} options={spaces.map(s=>[s.id,label(s)] as [string,string])}/>}
  <TalkConversation key={current.id} spaceId={current.id}/>
 </div>;
}
