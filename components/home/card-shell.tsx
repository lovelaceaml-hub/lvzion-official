'use client';
import type {ReactNode} from 'react';
import {SectionHeader,TextAction} from '../ui-kit';
import {setHidden,type HomeCardId} from '../../lib/home/cards';

/** One Home card (hm-p08): a small grey label with See all and Hide, then the app's own content. */
export default function HomeCardShell({id,title,href,children}:{id:HomeCardId;title:string;href?:string;children:ReactNode}){
 const titleId='home-card-'+id;
 return <section className="lvz-home-card" aria-labelledby={titleId} data-card={id}>
  <SectionHeader title={title} id={titleId} action={<span className="lvz-home-card-actions">
   {href&&<TextAction href={href} label={'Open '+title}>See all</TextAction>}
   <button type="button" className="ui-text-action lvz-home-card-hide" aria-label={'Hide '+title+' from Home'} onClick={()=>setHidden(id,true)}>Hide</button>
  </span>}/>
  {children}
 </section>;
}
