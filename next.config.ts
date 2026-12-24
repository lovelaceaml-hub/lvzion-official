import {withBotId} from 'botid/next/config';
import type {NextConfig} from 'next';
import {WORKBENCH_PAGES} from './lib/studio/pages.ts';
const privateHeaders=[{key:'Cache-Control',value:'private, no-store'},{key:'Referrer-Policy',value:'no-referrer'}];
const config:NextConfig={outputFileTracingIncludes:{'/api/studio/map':['./.studio/map.json'],'/api/studio/workbench':['./.studio/map.json'],'/api/studio/assist':['./.studio/map.json']},async headers(){return[
 {source:'/:path*',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'same-origin'},{key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; object-src 'none'"}]},
 // Mother's Love TV: framed only by lvz.app itself (Church Display, and the TV page around its sandboxed renderer).
 {source:'/mothers-love/tv/:path*',headers:[{key:'Content-Security-Policy',value:"frame-ancestors 'self'; base-uri 'self'; object-src 'none'"}]},
 {source:'/mothers-love/tv',headers:[{key:'Content-Security-Policy',value:"frame-ancestors 'self'; base-uri 'self'; object-src 'none'"}]},
 // The owner's Studio workbench shows these exact pages at each screen size. Only lvz.app itself may frame them.
 ...WORKBENCH_PAGES.filter(page=>page!=='/mothers-love/tv').map(source=>({source,headers:[{key:'Content-Security-Policy',value:"frame-ancestors 'self'; base-uri 'self'; object-src 'none'"}]})),
 {source:'/concert/:path*',headers:privateHeaders},
 {source:'/concert/mothers-love.ics',headers:[{key:'Content-Type',value:'text/calendar; charset=utf-8'},{key:'Content-Disposition',value:'inline; filename="mothers-love.ics"'}]},
 {source:'/auth/:path*',headers:privateHeaders},
 {source:'/api/:path*',headers:privateHeaders},
 {source:'/members/:path*',headers:privateHeaders},
 {source:'/sign-in',headers:privateHeaders},
 {source:'/activate',headers:privateHeaders},
 {source:'/sign-up',headers:privateHeaders},
 {source:'/reset-password',headers:privateHeaders},
 {source:'/sw.js',headers:[{key:'Cache-Control',value:'no-store, max-age=0'},{key:'Service-Worker-Allowed',value:'/'},{key:'Content-Type',value:'application/javascript; charset=utf-8'}]}
];}};
export default withBotId(config);
