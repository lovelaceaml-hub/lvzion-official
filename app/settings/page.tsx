import {redirect} from 'next/navigation';
/** Settings lives at /appearance; this address used to answer "Page not found". */
export default function SettingsPage(){redirect('/appearance');}
