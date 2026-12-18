import LegacyWorkspace from './legacy-workspace';
import MemberArea from '../../../components/member-area';
import {memberLocation,type MemberQuery} from '../../../lib/home/member-area';

export default async function MembersManage({searchParams}:{searchParams:Promise<MemberQuery>}){
 const query=await searchParams;
 if(process.env.LVZ_HOME_MANAGE_V1!=='true')return <LegacyWorkspace/>;
 return <MemberArea location={memberLocation(true,query)}/>;
}
