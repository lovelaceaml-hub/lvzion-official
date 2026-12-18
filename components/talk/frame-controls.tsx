'use client';

import {createContext,useContext,type ReactNode} from 'react';
import {MEMBER_HOME} from '../../lib/home/member-area';
import {FrameControls} from '../app-frame';

const MyWeekHref=createContext(MEMBER_HOME);

export function TalkNavigation({myWeekHref,children}:{myWeekHref:string;children:ReactNode}){
 return <MyWeekHref.Provider value={myWeekHref}>{children}</MyWeekHref.Provider>;
}

export default function TalkFrameControls(){
 const myWeekHref=useContext(MyWeekHref);
 return <FrameControls title="Talk" module="talk" left={{label:'My Week',icon:'calendar',href:myWeekHref}}
  right={{label:'Talk',icon:'chat',href:'/talk',active:true}}/>;
}
