import {redirect} from 'next/navigation';
/** Printed cards and old links still point here. Everyone now starts in the same place. */
export default function RequestAccess(){redirect('/sign-up');}
