import PasswordForms from '../../components/password-forms';
export const dynamic='force-dynamic';
export default async function ResetPassword({searchParams}:{searchParams:Promise<{choose?:string|string[]}>}){
 const {choose}=await searchParams;
 return <PasswordForms step={choose==='first'||choose==='new'?choose:'ask'}/>;
}
