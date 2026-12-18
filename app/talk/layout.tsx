import type {ReactNode} from 'react';
import {MEMBER_HOME,MY_WEEK} from '../../lib/home/member-area';
import {talkV2Enabled} from '../../lib/server/talk-v2';
import {TalkNavigation} from '../../components/talk/frame-controls';
import {TalkReporting} from '../../components/talk/report-sheet';
import TalkWorkspace from '../../components/talk/workspace';

export const dynamic='force-dynamic';

export default function TalkLayout({children}:{children:ReactNode}){
 const myWeekHref=process.env.LVZ_HOME_MANAGE_V1==='true'?MY_WEEK:MEMBER_HOME;
 return <TalkNavigation myWeekHref={myWeekHref}>
  <TalkReporting enabled={process.env.LVZ_TALK_MODERATION_ENABLED==='true'}>
   {talkV2Enabled()?<TalkWorkspace>{children}</TalkWorkspace>:children}
  </TalkReporting>
 </TalkNavigation>;
}
