import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMember} from '../../lib/member-check.ts';

type Claims={data:{claims:{sub?:unknown}}|null;error:unknown};
type Member={data:unknown;error:unknown};
function client(claims:Claims,member:Member={data:'member-1',error:null}){
 const calls:string[]=[];
 return {calls,
  auth:{
   getClaims:async()=>{calls.push('getClaims');return claims;},
   getUser:async()=>{calls.push('getUser');throw new Error('The sign-in check must not call the Auth server.');}
  },
  rpc:async(name:'my_membership_id')=>{calls.push(name);return member;}
 };
}
const signedIn:Claims={data:{claims:{sub:'user-1'}},error:null};

test('a signed-in member passes with one local token check and one database question',async()=>{
 const c=client(signedIn);
 assert.equal(await checkMember(c),c);
 assert.deepEqual(c.calls,['getClaims','my_membership_id']);
});

test('no session, a bad token or a token without a person is refused before the database is asked',async()=>{
 for(const claims of [{data:null,error:null},{data:null,error:new Error('bad signature')},{data:{claims:{}},error:null},{data:{claims:{sub:''}},error:null}] as Claims[]){
  const c=client(claims);
  await assert.rejects(checkMember(c),/Sign in required/);
  assert.deepEqual(c.calls,['getClaims']);
 }
});

test('the database has the last word: a refused or failed membership answer is refused',async()=>{
 for(const member of [{data:null,error:null},{data:'member-1',error:{code:'57014'}}] as Member[]){
  await assert.rejects(checkMember(client(signedIn,member)),/Membership access unavailable/);
 }
});
