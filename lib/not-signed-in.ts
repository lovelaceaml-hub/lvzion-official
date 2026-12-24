/** Members a leader manages who have not signed in yet, and the one link that works for all of them. */
export type NotSignedIn={memberIds:string[];link:string};
const ID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function parseNotSignedIn(value:unknown):NotSignedIn{
 const v=value as Record<string,unknown>|null;
 if(!v||!Array.isArray(v.memberIds)||v.memberIds.some(id=>typeof id!=='string'||!ID.test(id))||typeof v.link!=='string'||!/^https?:\/\//.test(v.link))throw new Error('The sign-in list could not be read.');
 return {memberIds:v.memberIds as string[],link:v.link};
}
/** The message a leader passes on. It names nobody, so one message fits a person or a group chat. */
export const signInMessage=(link:string)=>`Sign in to LV Zion: ${link}\nEnter your name and email. If you RSVP’d for the concert, use that email. Open the link in the email, then choose a password.`;
