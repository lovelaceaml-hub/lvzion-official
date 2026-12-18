/**
 * Public-page kit: the shared bad-language list. A match HOLDS the text for a person to review; it
 * never blocks, and a reviewer can still publish. No AI reads or judges anything. The database has
 * the same list (app_private.public_text_needs_hold); the database decides, this copy only tells the
 * sender up front. Keep both lists the same (tests/mothers-love.test.ts checks it).
 */
export const HOLD_WORDS=['fuck','fucking','shit','bitch','asshole','cunt','motherfucker'] as const;
const pattern=new RegExp(`\\b(?:${HOLD_WORDS.join('|')})\\b`,'i');
export function needsHold(...parts:(string|null|undefined)[]):boolean{
 try{return pattern.test(parts.map(p=>p??'').join('\n'));}catch{return true;}
}
