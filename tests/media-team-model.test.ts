import {mediaRequestIds} from '../lib/media-team/requests.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {driveEmbedUrl,driveLink,parseBrandPalette,slackChannelHref,slackChannelSlug} from '../lib/media-team/model.ts';
import {extractAiMention,extractAllAiMentions} from '../lib/media-team/mentions.ts';
import {fromPacific,pacificDisplay,dueThisWeek} from '../lib/media-team/time.ts';
test('only expected Google Drive URLs, without public sharing keys or redirect data',()=>{
 const good='https://drive.google.com/file/d/FictionalCut0123/view';
 assert.equal(driveLink(good+'?usp=share&resourcekey=example#fragment'),good);
 assert.equal(driveLink('https://drive.google.com/drive/u/2/folders/FictionalFolder0123/?usp=sharing'),
  'https://drive.google.com/drive/folders/FictionalFolder0123');
 for(const bad of ['https://drive.google.com.attacker.invalid/file/d/FictionalCut0123/view','https://user@drive.google.com/file/d/FictionalCut0123/view',
  'https://drive.google.com/open?id=FictionalCut0123','javascript:alert(1)','https://docs.google.com/document/d/FictionalCut0123','https://drive.google.com/anything'])assert.equal(driveLink(bad),null);
});
test('schedule uses Pacific time, validates DST and includes the whole current Monday–Sunday',()=>{
 assert.equal(fromPacific('2027-01-08T14:00'),'2027-01-08T22:00:00.000Z');
 assert.equal(fromPacific('2027-07-08T14:00'),'2027-07-08T21:00:00.000Z');
 assert.equal(fromPacific('2027-03-14T02:30'),null);
 assert.equal(fromPacific('2027-11-07T01:30'),null);
 const january=new Date('2027-01-01T08:00:00Z'),december=new Date('2027-01-01T07:59:00Z');
 assert.equal(pacificDisplay('2027-01-08T22:00:00Z',january),'Fri, Jan 8, 2:00 PM');
 assert.equal(pacificDisplay('2027-01-08T22:00:00Z',december),'Fri, Jan 8, 2027, 2:00 PM');
 assert.equal(pacificDisplay('2027-07-08T21:00:00Z',january),'Thu, Jul 8, 2:00 PM');
 const now=new Date('2027-01-04T10:00:00Z');
 assert.equal(dueThisWeek('2027-01-04T08:00:00Z',now),true);
 assert.equal(dueThisWeek('2027-01-04T07:59:00Z',now),false);
});

test('request IDs survive unchanged retries and are discarded on confirmation or access loss',()=>{
 let count=0;
 const requests=mediaRequestIds(()=>String(++count));
 const first=requests.begin('discussion',{event:'example',body:'Original'});
 const retry=requests.begin('discussion',{body:'Original',event:'example'});
 const changed=requests.begin('discussion',{event:'example',body:'Edited'});
 const otherAction=requests.begin('decision',{event:'example',body:'Original'});
 assert.equal(retry.id,first.id);
 assert.equal(new Set([first.id,changed.id,otherAction.id]).size,3);
 assert.equal(retry.confirm(),true);
 assert.notEqual(requests.begin('discussion',{event:'example',body:'Original'}).id,first.id);
 assert.equal(first.confirm(),false);
 requests.clear();
 assert.equal(changed.confirm(),false);
 assert.notEqual(requests.begin('discussion',{event:'example',body:'Edited'}).id,changed.id);
});

test('Drive embeds, Slack channel slugs/links, brand palettes, and @model mentions parse cleanly',()=>{
 assert.equal(
  driveEmbedUrl('https://drive.google.com/file/d/FictionalCut0123/view?usp=sharing'),
  'https://drive.google.com/file/d/FictionalCut0123/preview',
 );
 assert.equal(driveEmbedUrl('https://drive.google.com/drive/folders/FictionalFolder0123'),null);
 assert.equal(slackChannelSlug(' #Easter Film 2027! '), 'easter-film-2027');
 assert.equal(
  slackChannelHref({slack_workspace_url:'https://lvzion.slack.com/',slack_channel_id:'C012345678',slack_channel_name:'easter-film'}),
  'https://lvzion.slack.com/archives/C012345678',
 );
 assert.equal(
  slackChannelHref({slack_workspace_url:'https://evil.example.com',slack_channel_id:'C012345678',slack_channel_name:'easter-film'}),
  null,
 );
 assert.deepEqual(parseBrandPalette('#111113 Primary Ink\n#d97706 Warm Gold\ninvalid'),[
  {hex:'#111113',name:'Primary Ink'},
  {hex:'#D97706',name:'Warm Gold'},
 ]);
 assert.deepEqual(extractAiMention('Please @Gemini review the storyboard beats'),{
  handle:'gemini',
  prompt:'Please @Gemini review the storyboard beats',
 });
 assert.deepEqual(extractAllAiMentions('@claude write script and @resolve grade scene 2'),['claude','resolve']);
 assert.equal(extractAiMention('Email someone@claude.com without mention'),null);
});
