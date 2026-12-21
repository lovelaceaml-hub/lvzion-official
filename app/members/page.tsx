import LegacyHome from './legacy-home';
import MemberArea from '../../components/member-area';
import HomeActivity from '../../components/talk/home-activity';
import TalkReportNeed from '../../components/talk/report-need';
import {memberLocation,type MemberQuery} from '../../lib/home/member-area';

export default async function Members({searchParams}:{searchParams:Promise<MemberQuery>}){
 const query=await searchParams;
 const talkReportNeed=process.env.LVZ_TALK_MODERATION_ENABLED==='true'?<TalkReportNeed/>:undefined;
 const location=memberLocation(false,query);
 if(process.env.LVZ_HOME_MANAGE_V1!=='true')return <LegacyHome talkReportNeed={talkReportNeed} openWeek={location.page==='week'}/>;
 const talkActivity=location.page==='home'&&process.env.LVZ_TALK_V2_ENABLED==='true'?<HomeActivity/>:undefined;
 return <MemberArea location={location} talkActivity={talkActivity} talkReportNeed={location.page==='home'?talkReportNeed:undefined}/>;
}
