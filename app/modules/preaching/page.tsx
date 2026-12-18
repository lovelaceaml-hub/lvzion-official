import PreachingWorkspace from '../../../components/preaching/workspace';
export const metadata={title:'Preaching · LV Zion',robots:{index:false,follow:false}};
// The page shell holds no member data. Every read and save goes through /api/preaching, which needs a
// signed-in member and the module's access check; a signed-out visitor gets the Sign in button.
export default function Page(){return <PreachingWorkspace/>;}
