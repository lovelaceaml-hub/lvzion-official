'use client';
import {FrameControls} from './app-frame';
import {MANAGE,MEMBER_HOME,MY_GROUP,MY_WEEK,NOTIFICATIONS,PROFILE,type MemberPage} from '../lib/home/member-area';

export default function MemberAreaFrame({page,name,hasGroup,canManage}:{page:MemberPage;name:string;hasGroup:boolean;canManage:boolean}){
 return <FrameControls name={name} module={null} profileHref={PROFILE} headingHref={MEMBER_HOME}
  title={{home:'LV Zion',week:'My Week',notifications:'Notifications',people:'My Group',manage:'Manage',profile:'Profile'}[page]}
  home={{label:'Home',icon:'home',href:MEMBER_HOME,active:page==='home'}}
  left={{label:'My Week',icon:'calendar',href:MY_WEEK,active:page==='week'}}
  right={{label:'Notifications',icon:'bell',href:NOTIFICATIONS,active:page==='notifications'}}
  moreActive={page==='people'||page==='manage'||page==='profile'}
  more={[
   ...(hasGroup?[{label:'My Group',icon:'people' as const,href:MY_GROUP,active:page==='people'}]:[]),
   ...(canManage?[{label:'Manage',icon:'people' as const,href:MANAGE,active:page==='manage'}]:[]),
  ]}/>;
}
