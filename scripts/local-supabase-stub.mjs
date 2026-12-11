// Test-only stand-in for Supabase Auth and PostgREST on the fixed local loopback endpoint
// (http://127.0.0.1:54321, the address lib/runtime-config.ts accepts only in LOCAL integration mode).
// It runs the real migrations in an in-process PostgreSQL (PGlite) with the fictional members seed,
// answers GET /auth/v1/user and POST /rest/v1/rpc/<function> as the signed-in fictional member, and
// nothing else. Never used by production: production refuses any URL other than the hosted project.
// Used by scripts/test-signed-in-pages.mjs. Fictional data only.
import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const mid=n=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const uid=n=>'99999999-9999-4999-8999-'+String(n).padStart(12,'0');
const sid=n=>'aaaaaaaa-aaaa-4aaa-8aaa-'+String(n).padStart(12,'0');
/** Fictional people the browser can sign in as: 104 is the owner (technical administrator with the bootstrap receipt). */
export const ACTORS={owner:104,unitLeader:101,departmentManager:102,groupLeader:103,pastoral:105,member:107};

export async function startStub({port=54321,log=()=>{}}={}){
 const db=new PGlite();
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
 for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
 const people=Object.values(ACTORS);
 await db.exec(`begin;
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'stub-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[${people.join(',')}]) n on conflict do nothing;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[${people.join(',')}]) n on conflict do nothing;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'stub_'||n from unnest(array[${people.join(',')}]) n on conflict do nothing;
  update app_private.account_links set enabled=true,technical_enabled=true where member_id='${mid(ACTORS.owner)}';
  insert into app_private.bootstrap_receipts(auth_user_id) values('${uid(ACTORS.owner)}') on conflict do nothing;
 commit;`);
 // Worship Duty's live activation needs the verified owner above, so it runs after the seed (as on the hosted project).
 for(const p of (await readdir('supabase/migrations')).filter(p=>/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort())await db.exec(await readFile('supabase/migrations/'+p,'utf8'));
 // Apps registered on the hosted project by later owner steps are registered here too (fictional copy only).
 for(const [key,name,short,route] of [['continuous-display','Church Display','Display','/modules/continuous-display'],['work-mission-prayer','Morning Prayer','Prayer','/modules/work-mission-prayer'],['study-rooms','Study Room Reservation','Rooms','/modules/study-rooms']])
  await db.query(`insert into app_private.app_modules(module_key,display_name,short_name,description,accent,route_path,status,approved_at,approved_by)
   select $1,$2,$3,'Fictional local copy.','#111113',$4,'approved',now(),$5 where not exists(select 1 from app_private.app_modules where module_key=$1)`,[key,name,short,route,mid(ACTORS.owner)]).catch(e=>log('register '+key+': '+e.message));
 // Every app is approved, as on lvz.app, so members open them under the October 24 open-access rules.
 await db.exec(`update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()),approved_by=coalesce(approved_by,'${mid(ACTORS.owner)}') where status<>'approved'`).catch(e=>log('approve: '+e.message));
 const signatures=new Map();
 async function signature(fn){
  if(!signatures.has(fn)){
   const r=await db.query(`select coalesce(p.proargnames,'{}') names,(select coalesce(array_agg(format_type(t,null) order by i),'{}') from unnest(p.proargtypes) with ordinality u(t,i)) types,p.proretset retset,p.pronargs nargs
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1`,[fn]);
   signatures.set(fn,r.rows);
  }
  return signatures.get(fn);
 }
 const actorFrom=req=>{
  const token=(req.headers.authorization??'').replace(/^Bearer /,'');
  try{const payload=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());const n=Number(payload.lvz_actor);return people.includes(n)?n:null;}catch{return null;}
 };
 const send=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  let raw='';for await(const chunk of req)raw+=chunk;
  try{
   const actor=actorFrom(req);
   if(url.pathname==='/auth/v1/user'){
    if(!actor)return send(res,401,{code:401,msg:'Invalid token'});
    return send(res,200,{id:uid(actor),aud:'authenticated',role:'authenticated',email:`stub-${actor}@example.invalid`,email_confirmed_at:new Date(Date.now()-86400000).toISOString(),app_metadata:{provider:'email'},user_metadata:{},created_at:new Date(Date.now()-86400000).toISOString()});
   }
   const rpc=url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_0-9]+)$/);
   if(rpc&&req.method==='POST'){
    const fn=rpc[1],args=raw?JSON.parse(raw):{},keys=Object.keys(args);
    const sig=(await signature(fn)).find(s=>keys.every(k=>s.names.includes(k)));
    if(!sig)return send(res,404,{code:'PGRST202',message:`Could not find the function public.${fn}`,details:null,hint:null});
    const params=[],named=keys.map((k,i)=>{const type=sig.types[sig.names.indexOf(k)];const v=args[k];params.push(v===null||v===undefined?null:/json/.test(type)?JSON.stringify(v):typeof v==='object'?JSON.stringify(v):String(v));return `${k}=>$${i+1}::${type}`;});
    const call=`public.${fn}(${named.join(',')})`;
    const value=await db.transaction(async tx=>{
     if(actor)await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('request.jwt.claim.role','authenticated',true)`,[uid(actor),JSON.stringify({sub:uid(actor),role:'authenticated',session_id:sid(actor),aal:'aal1'})]);
     await tx.exec(actor?'set local role authenticated':'set local role anon');
     const r=sig.retset?await tx.query(`select to_jsonb(t) value from ${call} t`,params):await tx.query(`select ${call} value`,params);
     return sig.retset?r.rows.map(x=>x.value):r.rows[0]?.value??null;
    });
    log(`rpc ${fn} as ${actor??'anon'}`);
    return send(res,200,value);
   }
   return send(res,404,{code:'PGRST000',message:'Not available in the local stub',details:null,hint:null});
  }catch(e){
   log(`error ${url.pathname}: ${e.message}`);
   const code=e.code??'XX000';
   return send(res,code==='42501'?403:400,{code,message:e.message,details:null,hint:null});
  }
 });
 await new Promise(r=>server.listen(port,'127.0.0.1',r));
 return {db,close:async()=>{server.close();await db.close();},mid};
}

/** The session cookie the app's server reads (createServerClient stores it as sb-127-auth-token). */
export function sessionCookie(actor){
 const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const exp=Math.floor(Date.now()/1000)+86400;
 const access_token=`${b({alg:'none',typ:'JWT'})}.${b({sub:uid(actor),role:'authenticated',aud:'authenticated',exp,session_id:sid(actor),lvz_actor:actor})}.stub`;
 const session={access_token,refresh_token:'stub-refresh',token_type:'bearer',expires_in:86400,expires_at:exp,user:{id:uid(actor),aud:'authenticated',role:'authenticated',email:`stub-${actor}@example.invalid`,app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}};
 return {name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url')};
}
