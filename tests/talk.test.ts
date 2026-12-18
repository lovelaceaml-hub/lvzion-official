import test from 'node:test';
import assert from 'node:assert/strict';
import {ContractError,dayDivider,firstEmoji,firstUnread,isEmoji,micros,parseTalkCommand,startsGroup,talkFailure,type Message} from '../lib/talk/contract.ts';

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
 const m=(id:string,author:string,at:string):Message=>({id,spaceId:sid,kind:'message',body:'x',pinned:false,authorId:author,authorName:author,createdAt:at,edited:false,mine:false,canEdit:false,canRemove:false,canPin:false,files:[],reactions:[]});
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
