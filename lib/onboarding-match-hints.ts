import type {Drive,MatchRow} from './onboarding-drive.ts';

const TITLES=new Set([
 'brother','bro','br','sister','sis','sr','deacon','deac','dcn','deaconess',
 'missionary','elder','pastor','pastoral','mr','mrs','ms','dr',
]);
const normalized=(name:string)=>name.trim().replace(/\s+/g,' ').toLowerCase();

function personTokens(name:string){
 const plain=normalized(name).normalize('NFD').replace(/\p{M}/gu,'');
 const tokens=plain.match(/[\p{L}\p{N}]+/gu)??[];
 // Single letters are ambiguous. Only an explicitly marked title prefix can be dropped,
 // and it still needs a first name and surname token after it.
 if(tokens.length>2&&/^[bdsme]\.\s/u.test(plain))tokens.shift();
 while(tokens.length>2&&TITLES.has(tokens[0]??''))tokens.shift();
 return tokens;
}

export type MatchHint=
 |{kind:'exact'|'tokens'|'initial';memberId:string}
 |{kind:'none'|'ambiguous'|'used'};

function hint(row:MatchRow,people:{id:string;name:string;tokens:string[]}[],used:Set<string>):MatchHint{
 const source=personTokens(row.name);
 const first=source[0]??'';
 if(source.length<2||first.length<2)return {kind:'none'};
 const last=source.at(-1)!;
 const initial=source.length===2&&/^\p{L}$/u.test(last);
 const matches=people.filter(({tokens})=>{
  if(tokens.length<2)return false;
  if(!initial)return last.length>1&&tokens.length===source.length&&source.every((token,i)=>token===tokens[i]);
  const surname=tokens.at(-1)??'';
  return tokens[0]===first&&surname.length>1&&surname.startsWith(last);
 });
 if(matches.length>1)return {kind:'ambiguous'};
 const candidate=matches[0];
 if(!candidate)return {kind:'none'};
 if(used.has(candidate.id))return {kind:'used'};
 return {kind:initial?'initial':normalized(row.name)===normalized(candidate.name)?'exact':'tokens',memberId:candidate.id};
}

/** Re-evaluate advisory name leads against the current verifier-visible roster. */
export function matchListHints(drive:Pick<Drive,'members'|'rows'>):Map<string,MatchHint>{
 const people=drive.members.map(m=>({id:m.id,name:m.name,tokens:personTokens(m.name)}));
 const used=new Set(drive.rows.flatMap(r=>r.state==='confirmed'&&r.memberId?[r.memberId]:[]));
 return new Map(drive.rows.filter(r=>r.state==='open'||r.state==='exception').map(r=>[r.id,hint(r,people,used)]));
}
