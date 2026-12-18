import MothersLoveManage from '../../../../components/mothers-love/manage';
import '../../../../components/mothers-love/mothers-love.css';
export const metadata={title:'Manage · Mother\'s Love · LV Zion',robots:{index:false,follow:false}};
// The database decides who may review (ml_reviewer). Signed-out visitors are sent to sign in by the page's first read.
export default function Page(){return <MothersLoveManage/>;}
