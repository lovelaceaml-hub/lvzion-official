import {redirect} from 'next/navigation';

// The existing sanctuary positions use the regular Worship Duty roster.
export default function Page(){
 redirect('/modules/worship-duty');
}
