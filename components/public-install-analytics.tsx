'use client';
import {Analytics,type BeforeSendEvent} from '@vercel/analytics/react';
import {publicInstallPageview} from '../lib/public-page-analytics';

function beforeSend(event:BeforeSendEvent){
 return publicInstallPageview(event,window.location.href,document.referrer);
}

// Manual route/path tells the SDK not to track normal navigation automatically.
export default function PublicInstallAnalytics(){
 return <Analytics framework="next" route="/install" path="/install" beforeSend={beforeSend}/>;
}
