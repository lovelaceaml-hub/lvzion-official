// Real, disposable loopback Auth/PostgREST/Next.js/SMTP tests. No external email.
import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';import {request} from '@playwright/test';
import {readFileSync,existsSync,writeFileSync,rmSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {randomUUID} from 'node:crypto';
const root='/tmp/lvz-integration',base='http://127.0.0.1:3000';
if(process.env.LVZ_INTEGRATION_DIR!==root||process.env.VERCEL)throw new Error('Disposable local test stack required.');
const fixture=JSON.parse(readFileSync(root+'/fixtures.json')),keys=JSON.parse(readFileSync(root+'/credentials.json'));
const contexts=[];let passes=0;
const check=(label,value)=>{assert(value,label);passes++;console.log('PASS: '+label);};
const sql=q=>execFileSync('psql',['-h','/tmp','-p','55436','lvz_auth','-Atc',q],{encoding:'utf8'}).trim();
async function context(){const c=await request.newContext({baseURL:base,extraHTTPHeaders:{Origin:base}});contexts.push(c);return c;}
async function post(c,path,data){const r=await c.post(path,{data});return{status:r.status(),data:await r.json(),headers:r.headers()};}
async function workspace(c){const r=await c.get('/api/members');return{status:r.status(),data:await r.json()};}
function messages(email){return existsSync(root+'/outbox.ndjson')?readFileSync(root+'/outbox.ndjson','utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter(x=>x.recipient===email):[];}
async function token(email){for(let i=0;i<40;i++){const msg=messages(email).at(-1);if(msg){let text=msg.mime.slice(msg.mime.indexOf('\r\n\r\n')+4);if(/Content-Transfer-Encoding: base64/i.test(msg.mime))text=Buffer.from(text.replace(/\s/g,''),'base64').toString();else text=text.replace(/=\r\n/g,'').replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));const link=text.match(/http:\/\/127\.0\.0\.1:3000\/auth\/continue#[^\s"<>]+/)?.[0]?.replaceAll('&amp;','&');if(link)return Object.fromEntries(new URLSearchParams(new URL(link).hash.slice(1)));}await new Promise(r=>setTimeout(r,100));}throw new Error('Signup email was not captured by local sink.');}
try{
 if(process.env.LVZ_SIGNUP_HOOK_INTEGRATION==='true'){
  const r=await fetch('http://127.0.0.1:54321/auth/v1/signup',{method:'POST',headers:{apikey:keys.anon,'Content-Type':'application/json'},body:JSON.stringify({email:'hook-bypass@example.invalid',password:'Synthetic-Hook-Test-Password!',data:{role:'technical_admin'}})});
  check('real Auth hook rejects signup that bypasses app bot/rate checks',!r.ok);
  check('rejected direct signup creates no Auth identity',sql("select count(*) from auth.users where email='hook-bypass@example.invalid'")==='0');
 }
 let c=await context(),pastor=await context(),unit=await context(),declined=await context();
 const signup={firstName:'Jamie',lastName:'Integration',email:'signup-integration@example.invalid',password:'Synthetic-Signup-Password!'};
 const forged=await request.newContext({baseURL:base,extraHTTPHeaders:{Origin:'https://untrusted.example'}});contexts.push(forged);
 const before=sql('select count(*) from auth.users');
 await post(forged,'/api/auth/sign-up',signup);check('cross-origin signup never reaches Auth',sql('select count(*) from auth.users')===before);
 sql('update app_private.enrollment_settings set enabled=false');check('database activation switch blocks signup',(await post(c,'/api/auth/sign-up',signup)).status===503);sql('update app_private.enrollment_settings set enabled=true');
 let result=await post(c,'/api/auth/sign-up',signup);check('signup returns the generic answer',result.status===200&&result.data.message===resultGeneric());
 check('a password sent with a signup is ignored',(await post(await context(),'/api/auth/sign-in',{identifier:signup.email,password:signup.password})).status===401);
  check('real signup saves the correctly joined first and last names in Auth metadata',sql("select raw_user_meta_data->>'display_name' from auth.users where email='signup-integration@example.invalid'")==='Jamie Integration');
  check('signup preserves individually supplied first name in Auth metadata',sql("select raw_user_meta_data->>'first_name' from auth.users where email='signup-integration@example.invalid'")==='Jamie');
  check('signup preserves individually supplied last name in Auth metadata',sql("select raw_user_meta_data->>'last_name' from auth.users where email='signup-integration@example.invalid'")==='Integration');
 check('signup response is private and never cached',result.headers['cache-control'].includes('no-store'));
 check('unconfirmed signup cannot read workspace',(await workspace(c)).status===401);
 check('unconfirmed signup creates no member',sql("select count(*) from public.members where display_name='Jamie Integration'")==='0');
 const otp=await token(signup.email);check('local email uses explicit confirmation and fragment token',otp.type==='signup'&&!!otp.token_hash);
 const scanner=await c.get('/auth/continue#token_hash='+otp.token_hash+'&type=signup');check('email scanner GET cannot enroll',scanner.ok()&&sql("select count(*) from public.members where display_name='Jamie Integration'")==='0');
 c=await context();check('email confirmation succeeds without the signup browser cookies',(await c.storageState()).cookies.length===0);
 const confirmation=await post(c,'/api/auth/confirm',otp);check('real signup OTP creates Unassigned profile',confirmation.status===200&&confirmation.data.next==='/reset-password?choose=first');
 check('the password sent with the signup still does not work once the email is confirmed',(await post(await context(),'/api/auth/sign-in',{identifier:signup.email,password:signup.password})).status===401);
 const set=await post(c,'/api/auth/password',{password:signup.password,confirm:signup.password});check('the person who opened the email chooses the password and stays in',set.status===200&&set.data.next==='/members');
 let w=await workspace(c);check('own profile has intake status and null placement',w.status===200&&w.data.self.status==='intake'&&w.data.self.groupId===null&&w.data.self.unitId===null);
  check('own confirmed profile contains separate submitted names',w.data.self.firstName==='Jamie'&&w.data.self.lastName==='Integration');
  check('member names persist atomically in a private database record',sql("select first_name||' '||last_name from app_private.member_signup_names join app_private.member_private_contacts using(member_id) where email='signup-integration@example.invalid'")==='Jamie Integration');
 const mid=w.data.self.id;check('Unassigned cannot enumerate groups or member directory',w.data.groups.length===0&&w.data.directory.length===0&&w.data.unassignedMembers.length===0);
 check('Unassigned owns only their verified contact',w.data.contacts.email===signup.email);
 check('real Auth session cookies are HttpOnly',(await c.storageState()).cookies.every(x=>x.httpOnly));
 const privateFeedFixture=JSON.parse(sql(`
  with target as (
   select m.id as module_id,l.member_id from app_private.app_modules m
   cross join app_private.account_links l
   where m.status='approved' and m.module_key<>'media-team' and l.username='demo_101' order by m.id limit 1
  ), activity as (
   insert into app_private.module_activities(module_id,recipient_member_id,title,begins_at,ends_at)
   select module_id,member_id,'Fictional private activity',now(),now()+interval '1 hour' from target returning id
  ), notice as (
   insert into app_private.module_notices(module_id,recipient_member_id)
   select module_id,member_id from target returning id
  ), favorite as (
   insert into app_private.member_module_favorites(member_id,module_ids,version)
   select member_id,array[module_id],1 from target returning module_ids[1] as id
  )
  select json_build_object('activity',activity.id,'notice',notice.id,'favorite',favorite.id)
  from activity,notice,favorite`));
 const response=await c.get('/api/members/experience');
 check('confirmed Unassigned member can open the module feed',response.status()===200);
 const {modules,...personalFeed}=await response.json();
 const approved=JSON.parse(sql(`
  select json_agg(json_build_object(
   'id',id,'name',display_name,'shortName',short_name,'description',description,
   'accent',accent,'route',route_path,'status',status) order by id)
  from app_private.app_modules where status='approved' and approved_at is not null and module_key<>'media-team'`));
 const catalog=modules.map(({canManage,...entry})=>entry).sort((a,b)=>a.id.localeCompare(b.id));
 check('Unassigned sees every open app, not Media Team, with only its public fields',
  approved.length>0 && isDeepStrictEqual(catalog,approved));
 check('Unassigned has no module management privileges',modules.every(m=>m.canManage===false));
 check('new Unassigned feed exposes no private activity, notification or favorite from another member',
  isDeepStrictEqual(personalFeed,{activities:[],notifications:[],favorites:[],favoriteVersion:0}));
 const replay=await post(c,'/api/auth/confirm',otp);check('signup token cannot be consumed twice',replay.status!==200);
 await post(c,'/api/auth/sign-out',{});result=await post(c,'/api/auth/sign-in',{identifier:signup.email,password:signup.password});check('Unassigned can sign in again by email',result.status===200);
 const duplicate=await post(c,'/api/auth/sign-up',signup);check('duplicate email receives same generic signup message',duplicate.status===200&&duplicate.data.message===resultGeneric());
 check('duplicate signup cannot create another membership',sql("select count(*) from public.members where display_name='Jamie Integration'")==='1');
 await post(unit,'/api/auth/sign-in',{identifier:'demo_101',password:fixture.password});check('unit leader sees no Unassigned queue',(await workspace(unit)).data.unassignedMembers.length===0);
 const recipientFeed=await (await unit.get('/api/members/experience')).json();
 check('the intended recipient can see the private activity, notification and favorite',
  recipientFeed.activities.some(a=>a.id===privateFeedFixture.activity) &&
  recipientFeed.notifications.some(n=>n.id===privateFeedFixture.notice) &&
  recipientFeed.favorites.includes(privateFeedFixture.favorite));
 const payload={memberId:mid,unitId:'33333333-3333-4333-8333-000000000001',verified:'yes',reason:'Independently verified synthetic member'};
 const command=(ctx,action,p,requestId=randomUUID())=>post(ctx,'/api/members/command',{action,payload:p,requestId});
 check('unit leader cannot claim signup',(await command(unit,'enrollment.assign',payload)).status===403);
 await post(pastor,'/api/auth/sign-in',{identifier:'demo_105',password:fixture.password});check('pastoral leader sees pending signup',(await workspace(pastor)).data.unassignedMembers.some(x=>x.id===mid));
 check('assignment refuses unverified identity',(await command(pastor,'enrollment.assign',{...payload,verified:'no'})).status===409);
 const rid=randomUUID();const decisions=await Promise.all(Array.from({length:5},()=>command(pastor,'enrollment.assign',payload,rid)));check('concurrent initial assignment retries succeed',decisions.every(x=>x.status===200));
 check('concurrent assignment inserts one placement',sql("select count(*) from public.member_placements where member_id='"+mid+"'")==='1');
 check('concurrent assignment inserts one audit event',sql("select count(*) from app_private.audit_events where operation='enrollment.assign' and target_member_id='"+mid+"'")==='1');
 w=await workspace(c);check('existing session sees authorized assignment and history',w.data.self.status==='active'&&w.data.self.unitId===payload.unitId&&w.data.enrollment.placementHistory.length===1);
 check('assignment grants no leadership',Object.values(w.data.permissions).every(x=>x===false));
 check('stale rejection cannot undo placement',(await command(pastor,'enrollment.reject',{memberId:mid,reason:'Stale rejection attempt'})).status===409);
 const declinedSignup={...signup,firstName:'Declined',lastName:'Integration',email:'declined-integration@example.invalid'};await post(declined,'/api/auth/sign-up',declinedSignup);await post(declined,'/api/auth/confirm',await token(declinedSignup.email));await post(declined,'/api/auth/password',{password:signup.password,confirm:signup.password});const pending=(await workspace(declined)).data.self.id;
 check('decline command records decision',(await command(pastor,'enrollment.reject',{memberId:pending,reason:'Verified synthetic duplicate signup'})).status===200);
 check('declined session immediately loses access',(await workspace(declined)).status===401);
 check('declined signup cannot sign in',(await post(declined,'/api/auth/sign-in',{identifier:declinedSignup.email,password:signup.password})).status===401);
 check('no automatic roles created for signup',sql("select count(*) from app_private.role_assignments where member_id='"+mid+"'")==='0');
 // Confirmed the email, then closed the page before choosing a password.
 const stopped=await context();const stoppedSignup={...signup,email:'stopped-integration@example.invalid',firstName:'Stopped',lastName:'Halfway'};
 await post(stopped,'/api/auth/sign-up',stoppedSignup);await post(stopped,'/api/auth/confirm',await token(stoppedSignup.email));
 const later=await context();const mails=messages(stoppedSignup.email).length;await post(later,'/api/auth/sign-up',stoppedSignup);
 check('First time here again sends another link',messages(stoppedSignup.email).length===mails+1);
 await post(later,'/api/auth/confirm',await token(stoppedSignup.email));
 check('and the new link finishes the same profile',(await post(later,'/api/auth/password',{password:signup.password,confirm:signup.password})).data.next==='/members'&&sql("select count(*) from public.members where display_name='Stopped Halfway'")==='1');
 // A second link before the first is opened: only the newest works.
 const twice=await context();const twiceSignup={...signup,email:'twice-integration@example.invalid',firstName:'Twice',lastName:'Asked'};
 await post(twice,'/api/auth/sign-up',twiceSignup);const firstLink=await token(twiceSignup.email);await post(twice,'/api/auth/sign-up',twiceSignup);const secondLink=await token(twiceSignup.email);
 check('asking twice replaces the first link',firstLink.token_hash!==secondLink.token_hash&&(await post(twice,'/api/auth/confirm',firstLink)).status!==200&&(await post(twice,'/api/auth/confirm',secondLink)).status===200);
 // Suggested match: the sign-up joins a record a leader already had.
 const [recordId,recordName]=sql("select m.id||'|'||m.display_name from public.members m where m.status='active' and m.display_name like '% %' and not exists(select 1 from app_private.account_links l where l.member_id=m.id) order by m.id limit 1").split('|');
 const [recordFirst,recordLast]=[recordName.slice(0,recordName.indexOf(' ')),recordName.slice(recordName.indexOf(' ')+1)];
 const matched=await context();const matchSignup={...signup,email:'match-integration@example.invalid',firstName:recordFirst,lastName:recordLast};
 await post(matched,'/api/auth/sign-up',matchSignup);await post(matched,'/api/auth/confirm',await token(matchSignup.email));await post(matched,'/api/auth/password',{password:signup.password,confirm:signup.password});
 for(const path of ['/members','/api/members/experience','/modules/study-rooms','/modules/worship-duty'])await matched.get(path);
 const signupId=(await workspace(matched)).data.self.id;
 check('a member cannot read suggested matches',(await matched.get('/api/members/signup-matches')).status()===403);
 const suggestions=await (await pastor.get('/api/members/signup-matches')).json();
 check('the reviewer sees the likely record',suggestions.waiting.find(x=>x.id===signupId)?.matches[0]?.id===recordId);
 const joined=await post(pastor,'/api/members/duplicates',{action:'merge',keepId:recordId,mergeId:signupId,reason:'Suggested match confirmed: same name',requestId:randomUUID()});
 check('one tap joins them after the person has looked around the app',joined.status===200);
 await post(matched,'/api/auth/sign-in',{identifier:matchSignup.email,password:signup.password});
 check('the person signs in once more and opens the existing record',(await workspace(matched)).data.self?.id===recordId);
 const down=await post(await context(),'/api/auth/sign-up',{firstName:'Quota',lastName:'Reached',email:'quota-reached@example.invalid'});
 check('when the mail service refuses, the person is told instead of waiting for a link',down.status===200&&down.data.message.includes('having trouble')&&sql("select count(*) from app_private.audit_events where operation='account.mail_refused'")==='1');
 check('and the password page warns everyone the same way',(await post(await context(),'/api/auth/recover',{identifier:'nobody@example.invalid'})).data.message.includes('having trouble'));
 // A crowd over the sign-in service's own limit: every step says to try again, and nothing is used up.
 sql('delete from app_private.auth_attempt_buckets');
 const busy=await context(),busyEmail='busy-moment@example.invalid';await post(busy,'/api/auth/sign-up',{firstName:'Busy',lastName:'Moment',email:busyEmail});const busyLink=await token(busyEmail);
 const crowd=on=>on?writeFileSync(root+'/crowded',''):rmSync(root+'/crowded',{force:true});
 crowd(true);const early=await post(busy,'/api/auth/confirm',busyLink);crowd(false);
 check('a busy moment asks to try the link again',early.status===429&&early.data.error.includes('Many people'));
 check('and the same link then works',(await post(busy,'/api/auth/confirm',busyLink)).status===200);
 const busyPassword={password:signup.password,confirm:signup.password};
 crowd(true);const unsaved=await post(busy,'/api/auth/password',busyPassword);crowd(false);
 check('a busy moment does not blame the password',unsaved.status===429&&(await post(busy,'/api/auth/password',busyPassword)).status===200);
 crowd(true);const refused=await post(await context(),'/api/auth/sign-in',{identifier:busyEmail,password:signup.password});crowd(false);
 check('or the sign-in details',refused.status===429&&(await post(await context(),'/api/auth/sign-in',{identifier:busyEmail,password:signup.password})).status===200);
 sql('delete from app_private.auth_attempt_buckets');const rate=await context();let last;for(let i=0;i<12;i++)last=await post(rate,'/api/auth/sign-up',{...signup,email:'rate-probe@example.invalid'});
 check('one address gets at most 5 links, then an honest wait message',last.status===429&&last.data.error.includes('Wait 15 minutes')&&messages('rate-probe@example.invalid').length===5);
 console.log(`PASS: ${passes} real local signup/Auth/PostgREST/Next.js/SMTP assertions.`);
}catch(e){console.error('SIGNUP INTEGRATION FAILURE: '+e.message);process.exitCode=1;}finally{await Promise.all(contexts.map(c=>c.dispose()));}
function resultGeneric(){return 'If we can use that email, a link is on its way. Open it on any phone or computer to choose your password.';}
