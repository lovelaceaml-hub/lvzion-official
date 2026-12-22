import test from 'node:test';
import assert from 'node:assert/strict';
import {ContractError,dayDivider,firstEmoji,firstUnread,isEmoji,mentionPieces,mentionQuery,micros,namedIn,parseTalkCommand,pollChoices,pollShare,replyLabel,voteLabel,startsGroup,talkFailure,spaceTitle,openLabel,serviceWhen,type Message} from '../../lib/talk/contract.ts';

const rid='51000000-0000-4000-8000-000000000001',sid='52000000-0000-4000-8000-000000000002',mid='53000000-0000-4000-8000-000000000003';

test('any emoji is a reaction; words, letters and long strings are not',()=>{
 for(const e of ['❤️','🙏','👍🏽','👨‍👩‍👧','🇺🇸','✝️','🕊️','🎉','🏴󠁧󠁢󠁳󠁣󠁴󠁿'])assert.equal(isEmoji(e),true,e);
 for(const e of ['','a','lol','<3',':)','1','🎉 yes','é','你好','🎉'.repeat(17),' ',null,42])assert.equal(isEmoji(e),false,String(e));
 assert.equal(firstEmoji('  🙏 thank you'),'🙏');
 assert.equal(firstEmoji('no emoji here'),null);
 assert.equal(firstEmoji('👨‍👩‍👧'),'👨‍👩‍👧');
});
test('messages keep line breaks, need text or files, and refuse control characters',()=>{
 const post={op:'message.post',requestId:rid,spaceId:sid,body:' Line one\nLine two ',fileIds:[],pinned:false};
 assert.deepEqual(parseTalkCommand(post),{...post,body:'Line one\nLine two'});
 assert.throws(()=>parseTalkCommand({...post,body:'   '}),/Write something/);
 assert.equal((parseTalkCommand({...post,body:null,fileIds:[mid,mid]}) as {fileIds:string[]}).fileIds.length,1,'duplicate files collapse');
 assert.throws(()=>parseTalkCommand({...post,body:'bad\u0007'}),ContractError);
 assert.throws(()=>parseTalkCommand({...post,body:'x'.repeat(2001)}),/2000/);
 assert.throws(()=>parseTalkCommand({...post,fileIds:Array(7).fill(mid)}),/up to 6/);
 assert.throws(()=>parseTalkCommand({...post,extra:1}),ContractError);
 assert.throws(()=>parseTalkCommand({...post,spaceId:'nope'}),ContractError);
 assert.throws(()=>parseTalkCommand({op:'dm.send',requestId:rid}),/Unknown action/,'no private messages');
});
test('reactions, reads and uploads are checked before the database sees them',()=>{
 assert.equal(parseTalkCommand({op:'react',requestId:rid,messageId:mid,emoji:'🙌',on:true}).op,'react');
 assert.throws(()=>parseTalkCommand({op:'react',requestId:rid,messageId:mid,emoji:'amen',on:true}),/emoji/);
 assert.throws(()=>parseTalkCommand({op:'read',requestId:rid,spaceId:sid,at:'yesterday'}),ContractError);
 assert.equal(parseTalkCommand({op:'read',requestId:rid,spaceId:sid,at:'2026-12-18T01:00:00.000Z'}).op,'read');
 const file={op:'file.start',requestId:rid,spaceId:sid,name:'Photo.jpg',mime:'image/jpeg',size:1000};
 assert.equal(parseTalkCommand(file).op,'file.start');
 assert.throws(()=>parseTalkCommand({...file,mime:'application/x-msdownload'}),/can be shared/);
 assert.throws(()=>parseTalkCommand({...file,size:15*1024*1024+1}),/15 MB/);
 assert.throws(()=>parseTalkCommand({...file,name:'../secret'}),/Rename/);
 assert.throws(()=>parseTalkCommand({...file,size:0}),ContractError);
});
test('database errors map to plain messages without details',()=>{
 assert.equal(talkFailure({message:'TALK_DENIED',code:'42501'}).status,403);
 assert.equal(talkFailure({message:'anything',code:'42501'}).code,'TALK_DENIED');
 assert.equal(talkFailure({message:'GG_INVALID',code:'22023'}).code,'TALK_INVALID');
 assert.equal(talkFailure({message:'internal detail'}).status,503);
 assert.doesNotMatch(talkFailure({message:'internal detail'}).error,/internal/);
});
test('grouping, day dividers and the New line',()=>{
 const m=(id:string,author:string,at:string):Message=>({id,spaceId:sid,kind:'message',body:'x',pinned:false,authorId:author,authorName:author,createdAt:at,edited:false,mine:false,canEdit:false,canRemove:false,canPin:false,files:[],reactions:[],
  removed:false,parentId:null,canReply:true,canClose:false,repliesClosed:false,replyCount:0,lastReplyAt:null,replyNew:0,muted:false,mentions:[],mentionLeaders:false,mentionAll:false,forMe:false});
 const a=m('1','ava','2026-12-17T18:00:00Z'),b=m('2','ava','2026-12-17T18:03:00Z'),c=m('3','ava','2026-12-17T18:30:00Z'),d=m('4','ben','2026-12-17T18:31:00Z');
 assert.equal(startsGroup(undefined,a),true);assert.equal(startsGroup(a,b),false);assert.equal(startsGroup(b,c),true);assert.equal(startsGroup(c,d),true);
 const now=new Date('2026-12-18T20:00:00Z');
 assert.equal(dayDivider('2026-12-18T19:00:00Z',now),'Today');
 assert.equal(dayDivider('2026-12-17T19:00:00Z',now),'Yesterday');
 assert.equal(dayDivider('2026-12-14T19:00:00Z',now),'Monday, December 14');
 assert.equal(firstUnread([a,b,c,d],'2026-12-17T18:10:00Z','ben'),'3','after the read position, from someone else');
 assert.equal(firstUnread([a,d],null,'ava'),'4','your own messages are never new');
 assert.equal(firstUnread([a],'2026-12-18T00:00:00Z','ben'),null);
});

test('read positions keep the database time to the microsecond',()=>{
 assert.ok(micros('2026-12-17T18:00:00.123456+00:00')>micros('2026-12-17T18:00:00.123+00:00'));
 assert.equal(micros('2026-12-17T18:00:00.1234+00:00'),micros('2026-12-17T18:00:00.123400Z'));
 assert.equal(micros('2026-12-17T18:00:00Z'),Date.parse('2026-12-17T18:00:00Z')*1000);
 const m={id:'1',authorId:'ava',createdAt:'2026-12-17T18:00:00.123456+00:00'} as Message;
 assert.equal(firstUnread([m],'2026-12-17T18:00:00.123456+00:00','ben'),null,'read up to that exact message');
 assert.equal(firstUnread([m],'2026-12-17T18:00:00.123+00:00','ben'),'1','a millisecond read position is still before it');
});

test('replies, mentions and thread actions are checked before the database sees them',()=>{
 const post={op:'message.post',requestId:rid,spaceId:sid,body:'@Ava Example hi',fileIds:[],pinned:false};
 const reply=parseTalkCommand({...post,parentId:mid,mentions:[mid,mid],mentionLeaders:true,mentionAll:false});
 assert.deepEqual(reply,{...post,parentId:mid,mentions:[mid],mentionLeaders:true,mentionAll:false});
 assert.deepEqual(parseTalkCommand(post),post,'the new keys are optional');
 assert.throws(()=>parseTalkCommand({...post,parentId:mid,pinned:true}),/cannot be pinned/);
 assert.throws(()=>parseTalkCommand({...post,mentions:Array(21).fill(mid)}),/up to 20/);
 assert.throws(()=>parseTalkCommand({...post,mentions:['ava']}),ContractError);
 assert.throws(()=>parseTalkCommand({...post,mentionAll:'yes'}),ContractError);
 assert.equal(parseTalkCommand({op:'thread.close',requestId:rid,messageId:mid,closed:true}).op,'thread.close');
 assert.equal(parseTalkCommand({op:'thread.mute',requestId:rid,messageId:mid,muted:false}).op,'thread.mute');
 assert.equal(parseTalkCommand({op:'thread.read',requestId:rid,messageId:mid,at:'2026-12-18T01:00:00.123456+00:00'}).op,'thread.read');
 assert.throws(()=>parseTalkCommand({op:'thread.read',requestId:rid,messageId:mid,at:'soon'}),ContractError);
 assert.throws(()=>parseTalkCommand({op:'thread.close',requestId:rid,messageId:mid}),ContractError);
 for(const code of ['TALK_CLOSED','TALK_MENTION','TALK_EDIT_LATE','TALK_PIN_LIMIT'])assert.equal(talkFailure({message:code,code:'23514'}).code,code);
});
test('mention text: what is being typed, who is still named, and what shows in bold',()=>{
 assert.deepEqual(mentionQuery('Hi @Av',6),{start:3,query:'Av'});
 assert.deepEqual(mentionQuery('@',1),{start:0,query:''});
 assert.equal(mentionQuery('me@home',7),null,'an email-like word is not a mention');
 assert.equal(mentionQuery('Hi there',8),null);
 const people=[{id:'a',name:'Ava Example'},{id:'b',name:'Ben Example'}];
 assert.deepEqual(namedIn('@Ava Example and Ben',people),['a']);
 // A shared name names only the person picked; a longer name does not name the shorter one.
 const twins=[{id:'a',name:'Ava Example'},{id:'c',name:'Ava Example'},{id:'d',name:'Ava Exampleton'}];
 assert.deepEqual(namedIn('hi @Ava Example',twins,'',new Set(['c'])),['c']);
 assert.deepEqual(namedIn('hi @Ava Example',twins),[],'nobody guessed for a shared name');
 assert.deepEqual(namedIn('hi @Ava Exampleton!',twins),['d']);
 assert.deepEqual(namedIn('@Ava Exampleton',[{id:'a',name:'Ava Example'}]),[]);
 assert.deepEqual(namedIn('@Ava Example',people,'a'),[],'not yourself');
 const pieces=mentionPieces('@Ava Example ask @leaders and @everyone',{mentions:people,mentionLeaders:true,mentionAll:false},'a');
 assert.deepEqual(pieces.map(p=>[p.text,p.mention??'']),[['@Ava Example','me'],[' ask ',''],['@leaders','group'],[' and @everyone','']]);
 assert.equal(replyLabel(1),'1 reply');assert.equal(replyLabel(3),'3 replies');
});
test('forwarding names a message and a space, with an optional note',()=>{
 const f={op:'message.forward',requestId:rid,messageId:mid,spaceId:sid};
 assert.deepEqual(parseTalkCommand(f),f);
 assert.deepEqual(parseTalkCommand({...f,body:'  For everyone '}),{...f,body:'For everyone'});
 assert.deepEqual(parseTalkCommand({...f,body:null}),{...f,body:null});
 assert.throws(()=>parseTalkCommand({...f,spaceId:'nope'}),ContractError);
 assert.throws(()=>parseTalkCommand({...f,fileIds:[]}),ContractError,'files are not forwarded');
 assert.throws(()=>parseTalkCommand({op:'message.forward',requestId:rid,messageId:mid}),ContractError);
});
test('saving names a message, saved on or off, and an optional reminder time',()=>{
 const s={op:'message.save',requestId:rid,messageId:mid,saved:true};
 assert.deepEqual(parseTalkCommand(s),s);
 assert.deepEqual(parseTalkCommand({...s,remindAt:'2026-12-19T17:00:00.000Z'}),{...s,remindAt:'2026-12-19T17:00:00.000Z'});
 assert.deepEqual(parseTalkCommand({...s,remindAt:null}),{...s,remindAt:null});
 assert.throws(()=>parseTalkCommand({...s,remindAt:'tomorrow'}),ContractError);
 assert.throws(()=>parseTalkCommand({...s,saved:'yes'}),ContractError);
 assert.throws(()=>parseTalkCommand({...s,saved:false,remindAt:'2026-12-19T17:00:00.000Z'}),ContractError);
});
test('polls: a question, 2 to 6 different choices, votes by choice number, and closing',()=>{
 const p={op:'poll.create',requestId:rid,spaceId:sid,question:'Which day suits?',options:['Saturday','Sunday'],multi:false};
 assert.deepEqual(parseTalkCommand(p),p);
 assert.deepEqual(parseTalkCommand({...p,question:'  Which day suits? ',options:[' Saturday','Sunday ']}),p);
 assert.deepEqual(parseTalkCommand({...p,closesAt:'2026-12-20T01:00:00.000Z'}),{...p,closesAt:'2026-12-20T01:00:00.000Z'});
 for(const bad of [{question:'  '},{options:['Only']},{options:['A','B','C','D','E','F','G']},{options:['Same','same']},{options:['A','']},
  {options:['A','x'.repeat(81)]},{question:'x'.repeat(301)},{multi:'no'},{closesAt:'soon'},{options:['A','B\nC']}])
  assert.throws(()=>parseTalkCommand({...p,...bad}),ContractError,JSON.stringify(bad));
 const v={op:'poll.vote',requestId:rid,messageId:mid,choices:[0,2]};
 assert.deepEqual(parseTalkCommand(v),v);
 assert.deepEqual(parseTalkCommand({...v,choices:[1,1]}),{...v,choices:[1]});
 assert.deepEqual(parseTalkCommand({...v,choices:[]}),{...v,choices:[]});
 for(const choices of [[-1],[6],[0.5],['0'],null])assert.throws(()=>parseTalkCommand({...v,choices}),ContractError);
 assert.deepEqual(parseTalkCommand({op:'poll.close',requestId:rid,messageId:mid}),{op:'poll.close',requestId:rid,messageId:mid});
 const opts=(mine:number[])=>[0,1,2].map(i=>({text:String(i),count:0,mine:mine.includes(i)}));
 assert.deepEqual(pollChoices({multi:false,options:opts([])},1),[1]);
 assert.deepEqual(pollChoices({multi:false,options:opts([1])},2),[2],'one choice swaps');
 assert.deepEqual(pollChoices({multi:false,options:opts([1])},1),[],'tapping it again takes it back');
 assert.deepEqual(pollChoices({multi:true,options:opts([2])},0),[0,2]);
 assert.deepEqual(pollChoices({multi:true,options:opts([0,2])},2),[0]);
 assert.equal(pollShare(1,3),33);assert.equal(pollShare(0,0),0);
 assert.equal(voteLabel(1),'1 vote');assert.equal(voteLabel(2),'2 votes');
 assert.equal(talkFailure({message:'TALK_POLL_CLOSED'}).status,409);
});
test('scheduled posts: text and a time, cancelled by id',()=>{
 const c={op:'schedule.create',requestId:rid,spaceId:sid,body:'See you Sunday',sendAt:'2026-12-20T17:00:00.000Z'};
 assert.deepEqual(parseTalkCommand(c),c);
 assert.deepEqual(parseTalkCommand({...c,body:'  See you Sunday '}),c);
 for(const bad of [{body:'  '},{body:null},{sendAt:'Sunday'},{sendAt:null},{fileIds:[]},{spaceId:'x'}])
  assert.throws(()=>parseTalkCommand({...c,...bad}),ContractError,JSON.stringify(bad));
 assert.deepEqual(parseTalkCommand({op:'schedule.cancel',requestId:rid,scheduleId:mid}),{op:'schedule.cancel',requestId:rid,scheduleId:mid});
 assert.throws(()=>parseTalkCommand({op:'schedule.cancel',requestId:rid}),ContractError);
 assert.equal(talkFailure({message:'TALK_SCHEDULE_GONE'}).status,409);
});

test('department spaces: names, open places, service times and the Sunday switch',()=>{
 assert.equal(spaceTitle('group','Demo Group A'),'Demo Group A board');
 assert.equal(spaceTitle('unit','Demo Unit A1'),'Demo Unit A1 chat');
 assert.equal(spaceTitle('department','Usher Brothers'),'Usher Brothers team');
 assert.deepEqual([0,1,3].map(openLabel),['All filled','1 open place','3 open places']);
 assert.equal(serviceWhen('2026-12-19T18:00:00Z'),'Sat, Dec 19, 10:00 AM','Las Vegas time');
 assert.deepEqual(parseTalkCommand({op:'department.weekly',requestId:rid,spaceId:sid,on:false}),{op:'department.weekly',requestId:rid,spaceId:sid,on:false});
 assert.throws(()=>parseTalkCommand({op:'department.weekly',requestId:rid,spaceId:sid,on:'no'}));
 assert.throws(()=>parseTalkCommand({op:'department.weekly',requestId:rid,spaceId:sid,on:true,extra:1}));
});

test('space notification levels accept only an explicit level and space',()=>{
 const command={op:'space.level',requestId:rid,spaceId:sid};
 for(const level of ['everything','for_me','muted']){
  assert.deepEqual(parseTalkCommand({...command,level}),{...command,level});
 }
 for(const level of [null,undefined,'all',true]){
  assert.throws(()=>parseTalkCommand({...command,level}),ContractError);
 }
 assert.throws(()=>parseTalkCommand({...command,level:'muted',memberId:mid}),ContractError);
 assert.throws(()=>parseTalkCommand({...command,level:'muted',spaceId:'invalid'}),ContractError);
});
