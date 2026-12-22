import type {ReactNode} from 'react';
import {House} from './home-icons';
import {PageHeading} from './ui-kit';
import './auth.css';

/**
 * Sign in, sign up and account recovery in the Liquid Opal material (Atlas
 * main-signin, main-signup): a large app mark, the page heading and one glass
 * card holding the form. `after` sits below the card.
 */
export default function AuthShell({eyebrow,title,lede,children,after,mark=true,compact=false,split=false}:{eyebrow?:ReactNode;title:ReactNode;lede?:ReactNode;children:ReactNode;after?:ReactNode;mark?:boolean;compact?:boolean;split?:boolean}){
 if(compact){
  const splitHelp=split&&Boolean(after);
  return <main className={splitHelp?'lvz-auth lvz-auth--compact lvz-auth--split':'lvz-auth lvz-auth--compact'}>
   <div className="lvz-auth-main">
    {eyebrow&&<div className="lvz-auth-brand">{mark&&<House size={20} aria-hidden="true"/>}{eyebrow}</div>}
    <PageHeading title={title} lede={lede}/>
    <div className="lvz-auth-card">{children}</div>
   </div>
   {splitHelp?<aside className="lvz-auth-side" aria-label="Account help">{after}</aside>:after}
  </main>;
 }

 return <main className="lvz-auth">
  {mark?<span className="lvz-auth-mark" aria-hidden="true"><House size={34}/></span>:null}
  <PageHeading eyebrow={eyebrow} title={title} lede={lede}/>
  <div className="ui-glass lvz-auth-card">{children}</div>
  {after}
 </main>;
}
