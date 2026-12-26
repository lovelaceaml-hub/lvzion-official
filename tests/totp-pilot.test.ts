import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTotpPilotInput,totpPilotActor,totpPilotEnabled} from '../lib/totp-pilot.ts';
const admin='11111111-1111-4111-8111-111111111111';
const allow={LVZ_TOTP_PILOT_ACTOR:admin};
const technical={permissions:{technical:true}};
test('disabled by default and blocked on any production backend or deployment',()=>{
 const local={local:true,production:false};
 assert.equal(totpPilotEnabled({},local),false);
 const enabled={LVZ_TOTP_PILOT_ENABLED:'true'};
 assert.equal(totpPilotEnabled(enabled,local),true);
 assert.equal(totpPilotEnabled({...enabled,VERCEL_ENV:'production'},local),false);
 assert.equal(totpPilotEnabled({...enabled,LVZ_DATABASE_ENV:'isolated'},{local:false,production:true}),false);
 assert.equal(totpPilotEnabled({...enabled,LVZ_DATABASE_ENV:'isolated'},{local:false,production:false}),true);
 assert.equal(totpPilotEnabled(enabled,{local:false,production:false}),false);
});
test('only the server-allowlisted verified technical admin is eligible',()=>{
 assert.equal(totpPilotActor(admin,technical,allow),true);
 assert.equal(totpPilotActor(admin,{permissions:{technical:'true'}},allow),false);
 assert.equal(totpPilotActor(admin,{permissions:{technical:false,organization:true}},allow),false);
 assert.equal(totpPilotActor(undefined,technical,allow),false);
 assert.equal(totpPilotActor('22222222-2222-4222-8222-222222222222',technical,allow),false);
 assert.equal(totpPilotActor(admin,technical,{}),false);
});
test('verify requires a factor UUID and six digits; no unenroll or email operation exists',()=>{
 assert.deepEqual(parseTotpPilotInput({op:'verify',factorId:admin,code:'012345'}),{op:'verify',factorId:admin,code:'012345'});
 for(const input of [{op:'unenroll'},{op:'verify',factorId:'x',code:'012345'},{op:'verify',factorId:admin,code:'12345'},{op:'verify',factorId:admin,code:'1234567'},{op:'verify',factorId:admin,code:123456}])
  assert.throws(()=>parseTotpPilotInput(input));
});
