import {signInTo} from '../../../lib/sign-in-return';
import {studioOwner} from '../../../lib/server/studio-workbench';
import Workbench from '../../../components/studio/workbench';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Workbench | LVZ Studio', robots: {index: false, follow: false}};

export default async function WorkbenchPage({searchParams}: {searchParams: Promise<{page?: string | string[]}>}) {
  const status = await studioOwner(), {page} = await searchParams;
  if (status === 200) return <Workbench first={typeof page === 'string' ? page : ''} />;
  return <main className="ui-page" style={{padding: 24}}>
    <h1>Workbench</h1>
    {status === 401 ? <p><a href={signInTo('studio-workbench')}>Sign in to LV Zion</a></p> :
      <p>{status === 403 ? 'Studio is available to the LV Zion owner.' : 'Studio is temporarily unavailable.'}</p>}
  </main>;
}
