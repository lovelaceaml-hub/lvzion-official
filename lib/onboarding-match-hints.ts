import type {Drive,DriveMember,MatchRow} from './onboarding-drive.ts';

const TITLES=new Set([
 'brother','bro','br','sister','sis','sr','deacon','deac','dcn','deaconess',
 'missionary','elder','pastor','pastoral','mr','mrs','ms','dr',
]);
const normalized=(name:string)=>name.trim().replace(/\s+/g,' ').toLowerCase();

type Side='brothers'|'sisters';
function personName(name:string){
 const plain=normalized(name).normalize('NFD').replace(/\p{M}/gu,'');
 const tokens=plain.match(/[\p{L}\p{N}]+/gu)??[];
 const sides=new Set<Side>();
 const explicit=/^([bdsme])\.\s/u.exec(plain)?.[1]??/^(b|s)\s/u.exec(plain)?.[1];
 if(explicit){
  tokens.shift();
  if(explicit==='b')sides.add('brothers');
  if(explicit==='s')sides.add('sisters');
 }
 while(tokens.length>1&&TITLES.has(tokens[0]??'')){
  const title=tokens.shift();
  if(title==='brother'||title==='bro'||title==='br')sides.add('brothers');
  if(title==='sister'||title==='sis'||title==='sr')sides.add('sisters');
 }
 return {tokens,sides};
}

function placementSide(label:string):Side|null{
 const brothers=/\bbrothers?\b/i.test(label);
 const sisters=/\bsisters?\b/i.test(label);
 return brothers===sisters?null:brothers?'brothers':'sisters';
}

export type MatchHint=
 |{kind:'exact'|'tokens'|'initial'|'first';memberId:string}
 |{kind:'none'|'ambiguous'|'used'};

type Candidate=DriveMember&{tokens:string[];placementSides:(Side|null)[]};

function hint(row:MatchRow,people:Candidate[],used:Set<string>):MatchHint{
 const {tokens:source,sides}=personName(row.name);
 const first=source[0]??'';
 if(first.length<2||sides.size>1)return {kind:'none'};
 const last=source.at(-1)??'';
 const firstOnly=source.length===1;
 const initial=source.length===2&&/^\p{L}$/u.test(last);
 const matches=people.filter(person=>{
  const {tokens}=person;
  if(person.placementSides.some(side=>side&&sides.size&&!sides.has(side)))return false;
  if(firstOnly)return person.status==='active'&&Boolean(person.placementCategory)&&tokens[0]===first;
  if(tokens.length<2)return false;
  if(!initial)return last.length>1&&tokens.length===source.length&&source.every((token,i)=>token===tokens[i]);
  const surname=tokens.at(-1)??'';
  return tokens[0]===first&&surname.length>1&&surname.startsWith(last);
 });
 if(matches.length>1)return {kind:'ambiguous'};
 const candidate=matches[0];
 if(!candidate)return {kind:'none'};
 if(used.has(candidate.id))return {kind:'used'};
 const exact=normalized(row.name)===normalized(candidate.name);
 return {kind:firstOnly?'first':initial?'initial':exact?'exact':'tokens',memberId:candidate.id};
}

/** Re-evaluate advisory name leads against the current verifier-visible roster. */
export function matchListHints(drive:Pick<Drive,'members'|'rows'>):Map<string,MatchHint>{
 const people=drive.members.map(m=>({...m,tokens:personName(m.name).tokens,
  placementSides:[m.placementCategory??'',...m.place.split(' · ')].map(placementSide)}));
 const used=new Set(drive.rows.flatMap(r=>r.state==='confirmed'&&r.memberId?[r.memberId]:[]));
 const hints=new Map(drive.rows.filter(r=>r.state==='open'||r.state==='exception').map(r=>[r.id,hint(r,people,used)]));
 const claims=new Map<string,number>();
 for(const lead of hints.values())if('memberId' in lead)claims.set(lead.memberId,(claims.get(lead.memberId)??0)+1);
 for(const [id,lead] of hints)if(lead.kind==='first'&&(claims.get(lead.memberId)??0)>1)hints.set(id,{kind:'ambiguous'});
 return hints;
}
