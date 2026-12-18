// Tests the real server gate, read endpoint and UI in a disposable app with fictional session RPCs.
import {cp,mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'lvz-activity-browser-'));
const put=async(path,source)=>{
 await mkdir(join(dir,path,'..'),{recursive:true});
 await writeFile(join(dir,path),source);
};
try{
 for(const source of ['components','lib','styles','package.json','app/layout.jsx','app/globals.css',
  'app/talk/activity/page.tsx','app/api/talk/activity/view/route.ts','app/talk/settings/page.tsx','app/talk/saved/page.tsx']){
  await mkdir(join(dir,source,'..'),{recursive:true});
  await cp(join(root,source),join(dir,source),{recursive:true});
 }
 await symlink(join(root,'node_modules'),join(dir,'node_modules'),'dir');
 await symlink(join(root,'public'),join(dir,'public'),'dir');
 await cp(join(root,'tests/talk-activity-browser/member-fixture.ts'),join(dir,'lib/server/supabase.ts'));
 await put('next.config.mjs','export default {devIndicators:false};');
 await put('app/home-fixture/page.tsx',`
  import HomeActivity from '../../components/talk/home-activity';
  export default function Page(){return <main className="ui-main ui-narrow"><h1>Home fixture</h1><HomeActivity/></main>;}
 `);
 await put('app/modules/announcements/page.tsx',`export {default} from '../../../components/announcements/workspace';`);
 await put('app/api/announcements/route.ts',`
  import {noticeFixture} from '../../../lib/server/supabase';
  export async function GET(){return Response.json(await noticeFixture());}
 `);
 await put('app/sign-in/page.tsx','export default function Page(){return <h1>Fictional sign-in</h1>;}');
 const port=process.env.LVZ_ACTIVITY_TEST_PORT||'3897';
 const baseURL='http://127.0.0.1:'+port;
 await put('playwright.config.mjs',`
  import {defineConfig,devices} from '@playwright/test';
  export default defineConfig({
   testDir:${JSON.stringify(join(root,'tests/talk-activity-browser'))},outputDir:'./test-results',workers:1,
   use:{...devices['iPhone 13'],baseURL:${JSON.stringify(baseURL)},browserName:'chromium',
    launchOptions:{executablePath:process.env.LVZ_CHROMIUM_PATH,
     args:['--use-mock-keychain','--password-store=basic']},reducedMotion:'reduce'},
   webServer:{command:'node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port ${port}',
    url:${JSON.stringify(baseURL+'/home-fixture')},timeout:120000,reuseExistingServer:false},
  });
 `);
 for(const enabled of ['','true']){
  const code=await new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[join(root,'node_modules/@playwright/test/cli.js'),'test','--config',join(dir,'playwright.config.mjs'),...process.argv.slice(2)],
    {cwd:dir,stdio:'inherit',env:{...process.env,LVZ_TALK_V2_ENABLED:enabled,NEXT_TELEMETRY_DISABLED:'1'}});
   child.once('error',reject);
   child.once('exit',value=>resolve(value??1));
  });
  if(code){process.exitCode=code;break;}
 }
}finally{await rm(dir,{recursive:true,force:true});}
