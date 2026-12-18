import 'server-only';
/** Whether the sign-in page shows the human check. Off locally and until the hosted check is verified. */
export function signInCaptchaRequired(read:()=>{local:boolean}){
 try{return !read().local&&process.env.LVZ_SIGNUP_CAPTCHA_VERIFIED==='true';}catch{return false;}
}
