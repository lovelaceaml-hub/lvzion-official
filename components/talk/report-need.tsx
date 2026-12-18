'use client';

import {useCallback,useState} from 'react';
import {reportCount} from '../../lib/talk/moderation';
import {Bell} from '../home-icons';
import {IconBox,Row} from '../ui-kit';
import {useTalkRefresh} from './use-talk-refresh';

/** Home's generic moderation entry. The count endpoint applies the server gate and current reviewer scope. */
export default function TalkReportNeed(){
 const [openCount,setOpenCount]=useState(0);
 useTalkRefresh(useCallback(async(signal:AbortSignal)=>{
  setOpenCount(0);
  try{
   const response=await fetch('/api/talk/reports/count',{cache:'no-store',signal});
   const count=response.ok?reportCount(await response.json()):null;
   if(!signal.aborted&&count)setOpenCount(count.openCount);
   return Boolean(count);
  }catch{return false;}
 },[]));

 if(!openCount)return null;
 const count=openCount===1?'1 open case':openCount+' open cases';
 return <Row href="/talk/reports" title="Talk reports" detail="Needs review" lead={<IconBox><Bell size={20}/></IconBox>}
  end={<span className="ui-tag" aria-hidden="true">{openCount}</span>} label={'Talk reports, '+count}/>;
}
