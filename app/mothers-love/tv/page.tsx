import QRCode from 'qrcode';
import MothersLoveTv from '../../../components/mothers-love/tv-host';
import {signedMediaUrl} from '../../../lib/server/display-media';
export const metadata={title:'Mother\'s Love TV',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
const SEND_URL='https://lvz.app/mothers-love/send';
// The campaign song is kept out of Git (this repository is public): it lives in the private display-media bucket.
const SONG='mothers-love/campaign-song.mp3';
/**
 * The Mother's Love TV (slice 4): the old 11-screen renderer rebuilt inside lvz.app, fed by this app's own
 * records. Church Display shows it as its Mother's Love turn; the campaign song plays only while it is on
 * screen (ml-d07). The QR on screen always opens Send on lvz.app.
 */
export default async function Page(){
 const qr=await QRCode.toDataURL(SEND_URL,{margin:1,width:180,color:{dark:'#303342',light:'#fffdf6'}});
 const song=await signedMediaUrl(SONG).catch(()=>null);
 return <MothersLoveTv qrDataUrl={qr} submissionUrl={SEND_URL} songUrl={song}/>;
}
