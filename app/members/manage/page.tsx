import LegacyWorkspace from './legacy-workspace';
import MemberArea from '../../../components/member-area';
import {memberLocation,type MemberQuery} from '../../../lib/home/member-area';

export default async function MembersManage({searchParams}:{searchParams:Promise<MemberQuery>}){
 const query=await searchParams;
 const workMissionTeams=process.env.LVZ_WORK_MISSION_TEAMS_ENABLED==='true';
 if(process.env.LVZ_HOME_MANAGE_V1!=='true')return <LegacyWorkspace workMissionTeams={workMissionTeams}/>;
 return <MemberArea workMissionTeams={workMissionTeams} location={memberLocation(true,query)}/>;
}
