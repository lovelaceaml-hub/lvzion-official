import QRCode from 'qrcode';
export const dynamic='force-dynamic';
export const metadata={title:'Poster',robots:{index:false,follow:false}};
/** Printable QR poster (plan suggestion s08): the code opens Send on lvz.app, so new prints never use the old address. */
export default async function Poster(){
 // Printed copies always point at the production app, whatever server renders the page.
 const url='https://lvz.app/mothers-love/send';
 const svg=await QRCode.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:2,color:{dark:'#693b53',light:'#ffffff'}});
 return <section className="ml-poster">
  <h2>Share a word of Mother&apos;s love</h2>
  <p>Scan to thank someone for a word or deed that showed a mother&apos;s love.</p>
  <div className="ml-poster-qr" role="img" aria-label="QR code that opens the Send page" dangerouslySetInnerHTML={{__html:svg}}/>
  <p className="ml-poster-url">{url.replace(/^https:\/\//,'')}</p>
 </section>;
}
