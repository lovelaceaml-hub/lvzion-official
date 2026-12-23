import {normalizeIdentifier} from './contracts.ts';
import {signupNames} from './signup-name.ts';
import {resolveSettings} from './runtime-config.ts';
export const signupMessage='If we can use that email, a link is on its way. Open it on any phone or computer to choose your password.';
export function signupSettings(env:Record<string,string|undefined>){
 const c=resolveSettings(env);
 if(env.LVZ_SELF_SERVICE_SIGNUP_ENABLED!=='true')throw new Error('Signup is not activated.');
 if(c.production){if(env.LVZ_SIGNUP_DELIVERY_VERIFIED!=='true'||env.LVZ_BOT_PROTECTION_ENABLED!=='true')throw new Error('Production signup delivery and bot protection required.');}
 // The emailed link is made with server rights, so a hosted test copy without bot protection does not offer it.
 else if(!c.local)throw new Error('Signup runs in production and local tests only.');
 return c;
}
export function parseSignup(input:Record<string,unknown>){
 const email=normalizeIdentifier(input.email);
 const names=signupNames(input);
 if(!email.includes('@'))throw new Error('Invalid signup.');
 return {...names,email};
}
export function allowedSignupEmail(email:string,env:Record<string,string|undefined>,local:boolean){
 if(env.LVZ_DATABASE_ENV==='production')return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);
 return local&&email.endsWith('@example.invalid');
}

export function loginCaptcha(input:unknown,required:boolean){
 if(input!==undefined&&(typeof input!=='string'||input.length>4096))throw new Error('Invalid verification.');
 if(required&&(typeof input!=='string'||!input))throw new Error('Verification required.');
 return typeof input==='string'?input:undefined;
}

// A strength rejection is about the submitted password, not the account being checked.
export const signupPasswordFeedback=(code:string|undefined):string|undefined=>
 code==='weak_password'?'Choose a stronger, unique password and try again.':undefined;
