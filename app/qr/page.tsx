import {cookies} from 'next/headers';
import QrStation from '../../components/qr/station';
import {QR_COOKIE, readStationToken} from '../../lib/qr/session';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Lobby check-in · LV Zion', robots: {index: false, follow: false}, referrer: 'no-referrer'};

export default async function Page() {
  const station = readStationToken((await cookies()).get(QR_COOKIE)?.value);
  return <QrStation initialStation={station}/>;
}
