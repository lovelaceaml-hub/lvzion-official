// Proves prepared member logins on the disposable loopback stack: fictional people, no hosted project, no external mail.
import assert from 'node:assert/strict';import {request} from '@playwright/test';
import {readFileSync,existsSync} from 'node:fs';import {execFileSync} from 'node:child_process';
import {loginSql,undoSql} from './member-login-sql.mjs';
const root='/tmp/lvz-integration',base='http://127.0.0.1:3000';
if(process.env.LVZ_INTEGRATION_DIR!==root||process.env.VERCEL)throw new Error('Disposable local test stack required.');
let passes=0;const contexts=[];
const check=(label,value)=>{assert(value,label);passes++;console.log('PASS: '+label);};
const sql=q=>execFileSync('psql',['-h','/tmp','-p','55436','lvz_auth','-v','ON_ERROR_STOP=1','-At','-f','-'],{input:q,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
const refused=(q,words)=>{try{sql(q);return false;}catch(e){return String(e.stderr).includes(words);}};
const context=async()=>{const c=await request.newContext({baseURL:base,extraHTTPHeaders:{Origin:base}});contexts.push(c);return c;};
const post=async(c,path,data)=>{const r=await c.post(path,{data});return{status:r.status(),data:await r.json()};};
const outbox=()=>existsSync(root+'/outbox.ndjson')?readFileSync(root+'/outbox.ndjson','utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
const linkFor=email=>{const m=outbox().filter(x=>x.recipient===email).at(-1);if(!m)return null;
 let text=m.mime.slice(m.mime.indexOf('\r\n\r\n')+4);if(/Content-Transfer-Encoding: base64/i.test(m.mime))text=Buffer.from(text.replace(/\s/g,''),'base64').toString();else text=text.replace(/=\r\n/g,'').replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
 const link=text.match(/\/auth\/continue#([^\s"<>]+)/)?.[1]?.replaceAll('&amp;','&');return link?Object.fromEntries(new URLSearchParams(link)):null;};
const member=n=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0'),address=n=>`person-${n}@example.invalid`;
const actor=sql('select l.member_id from app_private.bootstrap_receipts b join app_private.account_links l using(auth_user_id) limit 1'),reason='Owner-directed: fictional login batch',people=Array.from({length:70},(_,i)=>500+i),password='Chosen-By-Member-1!';
try{
 sql(`insert into public.members(id,display_name,status) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'Person '||n,'intake' from generate_series(500,569) n;`);
 const list=people.map(n=>({memberId:member(n),email:address(n)}));
 const before=outbox().length,users=sql('select count(*) from auth.users');
 check('the whole batch is refused when one member already has a login',refused(loginSql([...list,{memberId:member(101),email:'other@example.invalid'}],{actor,reason}),'already has a login')&&sql('select count(*) from auth.users')===users);
 check('an email that already has a login is refused',refused(loginSql([{memberId:member(500),email:'test-101@example.invalid'}],{actor,reason}),'email already has a login'));
 check('only the owner can be the actor',refused(loginSql(list,{actor:member(101),reason}),'not the owner'));
 sql(`insert into app_private.member_private_contacts(member_id,email) values('${member(505)}','${address(505)}')`);
 sql(loginSql(list,{actor,reason}));
 check('70 accounts are prepared',sql(`select count(*) from app_private.audit_events where operation='account.prepared'`)==='70');
 await new Promise(r=>setTimeout(r,1500));
 check('preparing accounts sends no email',outbox().length===before);
 const c=await context();
 for(const guess of [' ','password','Chosen-By-Member-1!'])check('nobody can sign in before the link is used',(await post(c,'/api/auth/sign-in',{identifier:address(500),password:guess})).status===401);
 sql('delete from app_private.auth_attempt_buckets');
 // One member, asking in one browser and opening the email in another.
 await post(c,'/api/auth/recover',{identifier:address(500)});
 const link=linkFor(address(500));check('asking for a password sends one link to that address',link?.type==='recovery'&&!!link.token_hash);
 const phone=await context();
 check('the link works in a different browser',(await post(phone,'/api/auth/confirm',link)).data.next==='/reset-password?choose=new');
 const chosen=await post(phone,'/api/auth/password',{password,confirm:password});
 check('choosing a password opens the app without signing in again',chosen.status===200&&chosen.data.next==='/members'&&(await phone.get('/api/members')).status()===200);
 check('the choice cannot be repeated without a new link',(await post(phone,'/api/auth/password',{password:'Another-Choice-1!',confirm:'Another-Choice-1!'})).status===401);
 check('the link works once',(await post(await context(),'/api/auth/confirm',link)).status!==200);
 check('the member signs in with it',(await post(phone,'/api/auth/sign-in',{identifier:address(500),password})).status===200);
 const own=await (await phone.get('/api/members')).json();
 check('the login opens the existing member record',own.self?.id===member(500));
 // First time here: the same form for a member with a prepared login, under any name.
 const start=await context();const said=await post(start,'/api/auth/sign-up',{firstName:'Person',lastName:'Two',email:address(502)});const first=linkFor(address(502));
 check('First time here sends a prepared member the link to their own login',first?.type==='recovery'&&first.first==='1'&&(await post(start,'/api/auth/confirm',first)).data.next==='/reset-password?choose=first');
 await post(start,'/api/auth/password',{password,confirm:password});
 check('and opens their existing record',(await (await start.get('/api/members')).json()).self?.id===member(502));
 const unknown=await post(await context(),'/api/auth/sign-up',{firstName:'New',lastName:'Person',email:'new-person@example.invalid'});
 check('the answer is the same whether or not the email is on file',said.status===200&&JSON.stringify(said.data)===JSON.stringify(unknown.data));
 // Around the app: anyone can call Auth itself, because its address and publishable key are public.
 const anon=JSON.parse(readFileSync(root+'/credentials.json','utf8')).anon,strange='Strangers-Own-Choice-1!';
 const auth=async(path,body)=>{const r=await fetch('http://127.0.0.1:54321/auth/v1/'+path,{method:'POST',headers:{apikey:anon,'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json().catch(()=>null)};};
 const row=n=>sql(`select coalesce(encrypted_password,'')||'|'||coalesce(email_confirmed_at::text,'')||'|'||coalesce(raw_user_meta_data->>'planted','') from auth.users where email='${address(n)}'`);
 const untouched=row(504),direct=await auth('signup',{email:address(504),password:strange,data:{planted:'yes'}}),fresh=await auth('signup',{email:'nobody-on-file@example.invalid',password:strange});
 console.log('direct sign-up, on file:',direct.status,JSON.stringify(direct.body)?.replace(/[0-9a-f-]{36}/g,'<id>').slice(0,300));
 console.log('direct sign-up, not on file:',fresh.status,JSON.stringify(fresh.body)?.slice(0,300));
 console.log('row before',untouched,'after',row(504).replace(/\$2.{20,}?(?=\|)/,'<hash>'));
 check('calling Auth directly stores nothing on a prepared login',row(504)===untouched&&untouched==='||');
 check('and gives no session',!direct.body?.access_token);
 check('the password a stranger sent does not sign in',(await auth('token?grant_type=password',{email:address(504),password:strange})).status>=400);
 // Someone types another member's address into First time here.
 const other=await context();
 await post(other,'/api/auth/sign-up',{firstName:'Not',lastName:'Them',email:address(501),password:'Someone-Elses-Choice1!'});
 check('a stranger cannot sign in after signing up with a member address',(await post(other,'/api/auth/sign-in',{identifier:address(501),password:'Someone-Elses-Choice1!'})).status===401);
 const confirm=linkFor(address(501));
 check('signing up again sends that member a link',!!confirm);
 check('the member can open that link',(await post(await context(),'/api/auth/confirm',confirm)).status===200);
 check('and still cannot after the member opens that email',(await post(await context(),'/api/auth/sign-in',{identifier:address(501),password:'Someone-Elses-Choice1!'})).status===401);
 check('no second record is made',sql(`select count(*) from public.members where display_name='Not Them'`)==='0');
 // Undo removes only what was never used.
 sql(undoSql({actor,reason:'Owner-directed: undo the fictional batch',batch:reason}));
 check('undo keeps the used accounts and removes the rest',sql(`select count(*) from app_private.account_links where member_id::text like '44444444-4444-4444-8444-0000000005%'`)==='3');
 check('undo clears the emails it added and keeps one that was on file before',sql(`select count(*) from app_private.member_private_contacts where email like 'person-%'`)==='4'&&sql(`select email from app_private.member_private_contacts where member_id='${member(505)}'`)===address(505));
 sql(loginSql(list.slice(3),{actor,reason:'Owner-directed: second fictional batch'}));
 check('an undone batch can be prepared again',sql(`select count(*) from auth.users where email like 'person-%'`)==='70');
 // A crowd on one church network.
 if(process.argv.includes('--crowd')){
  sql('delete from app_private.auth_attempt_buckets');let sent=0,done=0;
  for(const n of people.slice(3)){
   const one=await context();const had=outbox().filter(x=>x.recipient===address(n)).length;
   await post(one,'/api/auth/sign-up',{firstName:'Person',lastName:'Sample',email:address(n)});
   if(outbox().filter(x=>x.recipient===address(n)).length===had)continue;sent++;
   const l=linkFor(address(n));if((await post(one,'/api/auth/confirm',l)).status!==200)continue;
   if((await post(one,'/api/auth/password',{password,confirm:password})).status!==200)continue;
   if((await post(one,'/api/auth/sign-in',{identifier:address(n),password})).status===200)done++;
  }
  console.log(`CROWD: ${people.length-3} people on one network in a few minutes: ${sent} got a link, ${done} signed in.`);
  if(process.argv.includes('--crowd-must-pass'))check('everyone in the crowd gets in',done===people.length-3);
 }
 console.log(`PASS: ${passes} prepared-login assertions.`);
}catch(e){console.error('MEMBER LOGIN INTEGRATION FAILURE: '+e.message.slice(0,600)+String(e.stderr??'').slice(0,600));process.exitCode=1;}finally{await Promise.all(contexts.map(c=>c.dispose()));}
