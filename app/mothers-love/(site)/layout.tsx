import type {Metadata} from 'next';
import type {ReactNode} from 'react';
import Link from 'next/link';
import {CAMPAIGN_TAGLINE,CAMPAIGN_TITLE} from '../../../lib/mothers-love/catalog';
import '../../../components/mothers-love/mothers-love.css';

// Public pages (no sign-in), in the warm campaign look Anthony chose for Mother's Love (ml-d02, 2026-12-17).
export const metadata:Metadata={title:{default:CAMPAIGN_TITLE,template:`%s · ${CAMPAIGN_TITLE}`},description:CAMPAIGN_TAGLINE,
 openGraph:{title:CAMPAIGN_TITLE,description:CAMPAIGN_TAGLINE,siteName:'LV Zion',type:'website'}};
export default function MothersLoveLayout({children}:{children:ReactNode}){
 return <div className="ml-warm">
  <section className="ml-hero" aria-labelledby="ml-campaign-title">
   <p className="ml-kicker">LV Zion</p>
   <h1 id="ml-campaign-title"><Link href="/mothers-love">{CAMPAIGN_TITLE}</Link></h1>
   <p className="ml-tagline">{CAMPAIGN_TAGLINE}</p>
   <nav aria-label="Mother's Love"><Link href="/mothers-love">Recognitions</Link><Link href="/mothers-love/send">Send</Link><Link href="/mothers-love/expressions">The nine expressions</Link><Link href="/mothers-love/sharing">Sharing guide</Link></nav>
  </section>
  <main className="ml-main">{children}</main>
 </div>;
}
