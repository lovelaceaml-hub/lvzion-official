'use client';
import {Analytics,type BeforeSendEvent} from '@vercel/analytics/react';
import {useEffect,useState} from 'react';
import {publicInstallPageview} from '../lib/public-page-analytics';

function beforeSend(event:BeforeSendEvent){
 return publicInstallPageview(event,window.location.href,document.referrer);
}

// Manual route/path tells the SDK not to track normal navigation automatically.
export default function PublicInstallAnalytics(){
 const [enabled,setEnabled]=useState(false);
 useEffect(()=>setEnabled(Boolean(beforeSend({type:'pageview',url:'/install'}))),[]);
 return enabled?<Analytics framework="next" route="/install" path="/install" beforeSend={beforeSend}
  basePath={process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH}
  configString={process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG}/>:null;
}
