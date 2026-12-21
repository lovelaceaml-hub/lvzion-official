import {redirect} from 'next/navigation';
import {GUIDANCE} from '../../../lib/worship-duty/guidance';

// Keep bookmarks and previously sent links working.
export default function Page(){
 redirect(GUIDANCE);
}
