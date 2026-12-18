import LegacyHome from './legacy-home';
import MemberArea from '../../components/member-area';
import {memberLocation,type MemberQuery} from '../../lib/home/member-area';

export default async function Members({searchParams}:{searchParams:Promise<MemberQuery>}){
 const query=await searchParams;
 if(process.env.LVZ_HOME_MANAGE_V1!=='true')return <LegacyHome/>;
 return <MemberArea location={memberLocation(false,query)}/>;
}
