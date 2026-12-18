// Mount only the production review surfaces in a disposable, loopback-only Next app.
import {cp,mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const port=Number(process.env.LVZ_TALK_REVIEW_TEST_PORT??30227);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Choose a valid loopback test port.');
const base='http://127.0.0.1:'+port;
const scratch=await mkdtemp(join(tmpdir(),'lvz-talk-review-'));
const put=async(path,source)=>{
 await mkdir(join(scratch,path,'..'),{recursive:true});
 await writeFile(join(scratch,path),source);
};
try{
 for(const source of ['components','lib','styles','package.json','app/layout.jsx','app/globals.css',
  'app/talk/layout.tsx','app/talk/reports/page.tsx','app/api/talk/reports']){
  await mkdir(join(scratch,source,'..'),{recursive:true});
  await cp(join(root,source),join(scratch,source),{recursive:true});
 }
 await symlink(join(root,'node_modules'),join(scratch,'node_modules'),'dir');
 await symlink(join(root,'public'),join(scratch,'public'),'dir');
 await cp(join(root,'tests/talk-review-browser/member-fixture.ts'),join(scratch,'lib/server/supabase.ts'));
 await put('lib/server/config.ts',`import 'server-only'; export const settings=()=>({origin:${JSON.stringify(base)}});`);
 await put('next.config.mjs','export default {devIndicators:false};');
 await put('app/review-health/route.ts','export const GET=()=>new Response("ready");');
 await put('app/sign-in/page.tsx',`
  import {returnPath} from '../../lib/sign-in-return';
  export default async function SignIn({searchParams}:{searchParams:Promise<{continue?:string}>}){
   const next=returnPath((await searchParams).continue);
   return <main><h1>Fictional sign-in</h1>{next&&<a href={next}>Continue after sign-in</a>}</main>;
  }`);
 await put('app/review-home/page.tsx',`
  import TalkReportNeed from '../../components/talk/report-need';
  export default function Home(){return <main className="ui-main ui-narrow"><h1>Needs you</h1><TalkReportNeed/></main>;}`);
 await put('playwright.config.mjs',`
  import {defineConfig} from '@playwright/test';
  export default defineConfig({
   testDir:${JSON.stringify(join(root,'tests/talk-review-browser'))},outputDir:'./test-results',workers:1,timeout:150000,
   use:{baseURL:${JSON.stringify(base)},viewport:{width:390,height:844},reducedMotion:'reduce',browserName:'chromium',
    launchOptions:{executablePath:process.env.LVZ_CHROMIUM_PATH,args:['--use-mock-keychain','--password-store=basic']}},
   webServer:{command:'node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port ${port}',
    url:${JSON.stringify(base+'/review-health')},timeout:180000,reuseExistingServer:false},
  });`);
 for(const enabled of ['','true']){
  const code=await new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[join(root,'node_modules/@playwright/test/cli.js'),'test','--config',join(scratch,'playwright.config.mjs')],
    {cwd:scratch,stdio:'inherit',env:{...process.env,LVZ_TALK_MODERATION_ENABLED:enabled,LVZ_TALK_V2_ENABLED:enabled,NEXT_TELEMETRY_DISABLED:'1'}});
   child.once('error',reject);
   child.once('exit',value=>resolve(value??1));
  });
  if(code){process.exitCode=code;break;}
 }
}finally{await rm(scratch,{recursive:true,force:true});}
