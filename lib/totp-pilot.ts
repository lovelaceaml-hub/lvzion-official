type Environment = Record<string,string|undefined>;
const guid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
/** Pilot is deliberately unshippable to a production backend or a production Vercel deployment. */
export function totpPilotEnabled(env:Environment, context:{local:boolean;production:boolean}) {
 return env.LVZ_TOTP_PILOT_ENABLED==='true' && env.VERCEL_ENV!=='production' && !context.production &&
  (context.local || env.LVZ_DATABASE_ENV==='isolated');
}
export function totpPilotActor(id:string|undefined, workspace:unknown, env:Environment) {
 if(!id || !guid.test(id) || !env.LVZ_TOTP_PILOT_ACTOR?.trim() || id!==env.LVZ_TOTP_PILOT_ACTOR.trim())return false;
 const data=workspace as {permissions?:{technical?:unknown}}|null;
 return data?.permissions?.technical===true;
}
export function parseTotpPilotInput(input:Record<string,unknown>){
 const op=input.op;
 if(op==='status'||op==='enroll')return {op} as const;
 if(op==='verify'&&typeof input.factorId==='string'&&guid.test(input.factorId)&&typeof input.code==='string'&&/^\d{6}$/.test(input.code))
  return {op,factorId:input.factorId,code:input.code} as const;
 throw new Error('Invalid pilot request');
}
