// Talk on the real /talk routes and the header button at phone size. API calls run the actual SQL in a disposable
// in-process database (group-goals-route-fixture.ts). Fictional people and a made up picture only.
import {test,expect,type Page} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:false});}
// A 1x1 PNG.
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');

test('header button, inbox, posting, any emoji, a picture, unread and privacy',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla,path:'/talk'});
 try{
  // Isla leads group A: the board and both unit chats.
  const header=page.getByRole('banner',{name:'Application header'});
  await expect(header.getByRole('link',{name:'Talk',exact:true})).toHaveAttribute('aria-current','page');
  await expect(page.getByRole('heading',{name:'Talk',level:1})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Group A board/})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Unit A1 chat/})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Unit A2 chat/})).toBeVisible();
  await capture(page,'talk-inbox-leader');

  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(page.getByRole('heading',{name:'Demo Group A board'})).toBeVisible();
  await expect(page.getByText('No messages yet')).toBeVisible();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional welcome\nSecond line https://example.org');
  await page.getByLabel('Pin as an announcement').check();
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const welcome=page.locator('.talk-msg').filter({hasText:'Fictional welcome'});
  await expect(welcome).toHaveAttribute('data-pinned','true');
  await expect(welcome.getByRole('link',{name:'https://example.org'})).toHaveAttribute('rel',/noopener/);
  await expect(page.locator('.talk-pin')).toContainText('Fictional welcome');

  // A picture from the leader.
  const attachment=page.locator('.talk-dock input[type=file]');
  await attachment.setInputFiles({name:'Fictional photo.png',mimeType:'image/png',buffer:PNG});
  await expect(page.locator('.talk-pending li[data-state="ready"]')).toHaveCount(1);
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.locator('.talk-pictures img[alt="Fictional photo.png"]')).toHaveJSProperty('naturalWidth',1);
  await expect(attachment).toHaveAttribute('accept',/image\/png/);

  // Gina (unit A1) has two new spaces; the header shows a dot.
  gg.use(member.gina);
  await page.goto('/talk');
  await expect(header.getByRole('link',{name:'Talk, 1 with new messages'})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Group A board, 2 new/})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Unit A2 chat/})).toHaveCount(0);
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(page.locator('#talk-new')).toBeVisible();
  // Any emoji: the quick bar, then one typed from the keyboard.
  await welcome.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'React with 🙏'}).click();
  await expect(welcome.getByRole('button',{name:'🙏 1, including you'})).toHaveAttribute('aria-pressed','true');
  await welcome.getByRole('button',{name:'Add a reaction'}).click();
  const picker=page.getByRole('dialog',{name:'Choose an emoji'});
  await picker.getByPlaceholder('Type or paste any emoji').fill('🦁');
  await picker.getByRole('button',{name:'Use 🦁'}).click();
  await expect(welcome.getByRole('button',{name:'🦁 1, including you'})).toBeVisible();
  await capture(page,'talk-conversation-member');
  // Reading it clears the dot.
  await page.goto('/talk');
  await expect(header.getByRole('link',{name:'Talk',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:/Demo Group A board, /})).toHaveCount(0);

  // Gina cannot edit or pin the leader's message; she can edit her own.
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional reply from Gina');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const reply=page.locator('.talk-msg').filter({hasText:'Fictional reply from Gina'});
  await reply.getByRole('button',{name:/Actions for/}).click();
  const sheet=page.getByRole('dialog',{name:'Message actions'});
  await expect(sheet.getByRole('button',{name:/Pin/})).toHaveCount(0);
  await sheet.getByRole('button',{name:'Edit'}).click();
  const edit=page.locator('.talk-edit');
  await edit.getByLabel('Edit message').fill('Fictional reply, edited');
  await edit.getByRole('button',{name:'Save'}).click();
  await expect(page.locator('.talk-msg').filter({hasText:'Fictional reply, edited'})).toContainText('(edited)');
  await welcome.getByRole('button',{name:/Actions for/}).click();
  await expect(sheet.getByRole('button',{name:'Edit'})).toHaveCount(0);
  await expect(sheet.getByRole('button',{name:'Remove'})).toHaveCount(0);
  await sheet.getByRole('button',{name:'Cancel'}).click();

  // Losing access while the board is open (here: another account) clears what was shown on the next refresh.
  const board=new URL(page.url()).pathname;
  gg.use(member.cara);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Not available right now')).toBeVisible();
  await expect(page.getByText('Fictional welcome')).toHaveCount(0);
  await expect(page.getByPlaceholder('Message Demo Group A')).toHaveCount(0);

  // Cara (group B) cannot open group A's board by its address.
  await page.goto(board);
  await expect(page.getByText('Not available right now')).toBeVisible();
  await expect(page.getByText('Fictional welcome')).toHaveCount(0);
 }finally{await gg.close();}
});

test('replies one level deep, @mentions with a picker, for-you counts, closing replies and stop telling me',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  const header=page.getByRole('banner',{name:'Application header'});
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  // The @ picker lists people who can read the board.
  const box=page.getByPlaceholder('Message Demo Group A');
  await box.fill('Can @Be');
  const menu=page.getByRole('listbox',{name:'People to mention'});
  await expect(menu.getByRole('option',{name:/Ben Example/})).toBeVisible();
  await expect(menu.getByRole('option',{name:/Cara Example/})).toHaveCount(0);
  await expect(menu.getByRole('option',{name:/@everyone/})).toHaveCount(0);
  await menu.getByRole('button',{name:/Ben Example/}).click();
  await expect(box).toHaveValue('Can @Ben Example ');
  await box.pressSequentially('bring chairs?');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const ask=page.locator('.talk-msg').filter({hasText:'bring chairs?'});
  await expect(ask.locator('.talk-mention')).toHaveText('@Ben Example');
  await capture(page,'talk-mention-sent');

  // Ben sees it as for him, answers in the thread.
  gg.use(member.ben);
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/Demo Group A board, 1 new, 1 for you/})).toBeVisible();
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(ask).toHaveAttribute('data-for-me','true');
  await expect(ask.locator('.talk-mention')).toHaveAttribute('data-me','true');
  await ask.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Reply'}).click();
  const thread=page.getByRole('dialog',{name:'Replies'});
  await expect(thread.getByText('No replies yet')).toBeVisible();
  // Problems while replying show inside the sheet, not behind it.
  await thread.locator('input[type=file]').setInputFiles({name:'Fictional tool.exe',mimeType:'application/x-msdownload',buffer:Buffer.from('x')});
  await expect(thread.getByRole('status').filter({hasText:'can be shared'})).toBeVisible();
  await thread.getByPlaceholder('Reply').fill('Fictional yes, six chairs');
  await thread.getByRole('button',{name:'Send reply'}).click();
  await expect(thread.locator('.talk-msg').filter({hasText:'Fictional yes, six chairs'})).toBeVisible();
  await expect(thread.getByText('1 reply',{exact:true})).toBeVisible();
  await capture(page,'talk-thread');
  await thread.getByRole('button',{name:'Close replies view'}).click();
  await expect(ask.getByRole('button',{name:/^1 reply/})).toBeVisible();
  await expect(page.locator('.talk-msg').filter({hasText:'six chairs'})).toHaveCount(0);

  // Gina follows her own question: the reply counts for her, and opening it clears that.
  gg.use(member.gina);
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/Demo Group A board, 1 for you/})).toBeVisible();
  await expect(header.getByRole('link',{name:'Talk, 1 with new messages'})).toBeVisible();
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await ask.getByRole('button',{name:'1 reply, 1 new'}).click();
  await expect(thread.locator('.talk-msg').filter({hasText:'six chairs'})).toBeVisible();
  await expect(thread.getByRole('button',{name:'Mute thread'})).toBeVisible();
  await expect(thread.getByRole('button',{name:'Close replies',exact:true})).toHaveCount(0);
  await thread.getByRole('button',{name:'Close replies view'}).click();
  await expect(ask.getByRole('button',{name:'1 reply'})).toBeVisible();
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/Demo Group A board, /})).toHaveCount(0);

  // Isla leads the group: she can use @everyone and close replies.
  gg.use(member.isla);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await box.fill('@ev');
  await menu.getByRole('button',{name:/@everyone/}).click();
  await box.pressSequentially('Fictional rehearsal moved');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.locator('.talk-msg').filter({hasText:'rehearsal moved'}).locator('.talk-mention')).toHaveText('@everyone');
  await ask.getByRole('button',{name:/^1 reply/}).click();
  await thread.getByRole('button',{name:'Close replies',exact:true}).click();
  await expect(thread.getByRole('button',{name:'Open replies'})).toBeVisible();
  await thread.getByRole('button',{name:'Close replies view'}).click();

  // Eira is named by @everyone, and cannot reply once replies are closed.
  gg.use(member.eira);
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/Demo Group A board, 2 new, 1 for you/})).toBeVisible();
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await ask.getByRole('button',{name:/1 reply.*closed/}).click();
  await expect(thread.getByText('Replies are closed.')).toBeVisible();
  await expect(thread.getByPlaceholder('Reply')).toHaveCount(0);
 }finally{await gg.close();}
});

test('forwarding a unit chat message to the group board: the card follows the original',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Unit A1 chat/}).click();
  await page.getByPlaceholder(/^Message Demo Unit A1/).fill('Fictional: rehearsal moved to 7 PM');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const original=page.locator('.talk-msg').filter({hasText:'rehearsal moved to 7 PM'});
  await original.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Forward'}).click();
  const sheet=page.getByRole('dialog',{name:'Forward your message'});
  await expect(sheet.getByRole('radio',{name:/Demo Unit A1/})).toHaveCount(0);
  await sheet.getByRole('radio',{name:/^Demo Group A Group board/}).check();
  await expect(sheet.getByRole('note')).toContainText('Everyone who can read Demo Group A will see this message');
  await sheet.getByLabel('Add a note (optional)').fill('Fictional note for everyone');
  await capture(page,'talk-forward-sheet');
  await sheet.getByRole('button',{name:'Forward',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Forwarded to Demo Group A.'})).toBeVisible();

  // Ben (unit A2) sees the card on the board but cannot open the unit chat it came from.
  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  const card=page.locator('.talk-msg').filter({hasText:'Fictional note for everyone'});
  await expect(card.getByRole('group',{name:/Forwarded from Demo Unit A1/})).toContainText('rehearsal moved to 7 PM');
  await expect(card.getByRole('link',{name:'Open original'})).toHaveCount(0);
  await capture(page,'talk-forward-card');

  // Eira (unit A1) can open it.
  gg.use(member.eira);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await card.getByRole('link',{name:'Open original'}).click();
  await expect(page.getByRole('heading',{name:'Demo Unit A1 chat'})).toBeVisible();
  await expect(page.locator('.talk-msg').filter({hasText:'rehearsal moved to 7 PM'})).toBeVisible();
  await expect(page).toHaveURL(/\/talk\/[0-9a-f-]{36}$/);

  // Gina removes the original: the card no longer shows its text.
  gg.use(member.gina);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Unit A1 chat/}).click();
  await original.getByRole('button',{name:/Actions for/}).click();
  page.once('dialog',d=>void d.accept());
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Remove'}).click();
  await expect(original).toHaveCount(0);
  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(card.getByText('The original message was removed.')).toBeVisible();
  await expect(card).not.toContainText('rehearsal moved');
 }finally{await gg.close();}
});

test('threads inbox: followed threads across spaces open straight into their replies',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await expect(page.getByRole('link',{name:'Threads',exact:true})).toBeVisible();
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional: who has the keys?');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.locator('.talk-msg').filter({hasText:'who has the keys?'})).toBeVisible();

  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  const ask=page.locator('.talk-msg').filter({hasText:'who has the keys?'});
  await ask.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Reply'}).click();
  const thread=page.getByRole('dialog',{name:'Replies'});
  await thread.getByPlaceholder('Reply').fill('Fictional: I do');
  await thread.getByRole('button',{name:'Send reply'}).click();
  await expect(thread.locator('.talk-msg').filter({hasText:'Fictional: I do'})).toBeVisible();

  // Gina sees the thread on the Talk page and opens it from the threads inbox.
  gg.use(member.gina);
  await page.goto('/talk');
  await page.getByRole('link',{name:'Threads, 1 with new replies'}).click();
  await expect(page.getByRole('heading',{name:'Threads'})).toBeVisible();
  const row=page.getByRole('link',{name:/^You: Fictional: who has the keys\?, in Demo Group A board, 1 reply, 1 new/});
  await expect(row).toBeVisible();
  await capture(page,'talk-threads');
  await row.click();
  await expect(thread.locator('.talk-msg').filter({hasText:'Fictional: I do'})).toBeVisible();
  await expect(page).toHaveURL(/\/talk\/[0-9a-f-]{36}$/);
  await thread.getByRole('button',{name:'Close replies view'}).click();
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:'Threads',exact:true})).toBeVisible();

  // Eira follows nothing yet.
  gg.use(member.eira);
  await page.goto('/talk/threads');
  await expect(page.getByText('No threads yet.')).toBeVisible();
 }finally{await gg.close();}
});

test('Seen by shows only on your own messages, with names on tap',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional: practice at 7');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const msg=page.locator('.talk-msg').filter({hasText:'practice at 7'});
  await expect(msg).toBeVisible();
  await expect(msg.getByRole('button',{name:/^Seen by/})).toHaveCount(0);

  // Ben opens the board, which reads up to Gina's message; he sees no count on it.
  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(msg).toBeVisible();
  await expect(msg.getByRole('button',{name:/^Seen by/})).toHaveCount(0);
  await page.goto('/talk');

  gg.use(member.gina);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await msg.getByRole('button',{name:'Seen by 1'}).click();
  const sheet=page.getByRole('dialog',{name:'Seen by'});
  await expect(sheet.getByRole('listitem')).toHaveText(['Ben Example']);
  await expect(sheet).toContainText('Only you see this.');
  await capture(page,'talk-seen-by');
  await sheet.getByRole('button',{name:'Close'}).click();

  // Inside the Replies sheet, closing Seen by leaves the replies open.
  await msg.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Reply'}).click();
  const thread=page.getByRole('dialog',{name:'Replies'});
  await thread.getByPlaceholder('Reply').fill('Fictional: and bring water');
  await thread.getByRole('button',{name:'Send reply'}).click();
  await expect(thread.locator('.talk-msg').filter({hasText:'and bring water'})).toBeVisible();
  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await msg.getByRole('button',{name:/^1 reply/}).click();
  await expect(thread.locator('.talk-msg').filter({hasText:'and bring water'})).toBeVisible();
  await page.goto('/talk');
  gg.use(member.gina);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await msg.getByRole('button',{name:/^1 reply/}).click();
  const reply=thread.locator('.talk-msg').filter({hasText:'and bring water'});
  await reply.getByRole('button',{name:'Seen by 1'}).click();
  await expect(sheet.getByRole('listitem')).toHaveText(['Ben Example']);
  await sheet.getByRole('button',{name:'Close'}).click();
  await expect(sheet).toBeHidden();
  await expect(thread).toBeVisible();
 }finally{await gg.close();}
});

// A phone outside Las Vegas: reminders are picked and shown on the phone's own clock.
test.describe(()=>{test.use({timezoneId:'America/New_York'});
test('save for later with a reminder; the Saved page lists it, due reminders first with Done',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByPlaceholder('Message Demo Group A').fill('Fictional: bring chairs Saturday');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const msg=page.locator('.talk-msg').filter({hasText:'bring chairs Saturday'});
  await expect(msg).toBeVisible();

  gg.use(member.eira);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await msg.getByRole('button',{name:/Actions for/}).click();
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Save for later'}).click();
  const sheet=page.getByRole('dialog',{name:'Save for later'});
  await sheet.getByRole('radio',{name:'In 1 hour'}).check();
  await capture(page,'talk-save-sheet');
  const now=new Date(),reminder=new Date(now.getTime()+3600e3);
  await page.clock.setFixedTime(now);
  const zone={timeZone:'America/New_York'};
  const day=new Intl.DateTimeFormat('en-CA',{...zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const label=(day.format(now)===day.format(reminder)?'today':new Intl.DateTimeFormat('en-US',{...zone,weekday:'long',month:'long',day:'numeric'}).format(reminder))+
   ' at '+new Intl.DateTimeFormat('en-US',{...zone,hour:'numeric',minute:'2-digit'}).format(reminder);
  await sheet.getByRole('button',{name:'Save',exact:true}).click();
  const status=page.getByRole('status').filter({hasText:'Saved. Reminder '+label+'.'});
  await expect(status).toBeVisible();
  await expect(status).toHaveText('Saved. Reminder '+label+'.');
  await expect(msg.locator('.talk-saved-mark')).toHaveText('Saved · reminder '+label);

  // Nobody else sees it.
  gg.use(member.ben);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await expect(msg).toBeVisible();
  await expect(msg.locator('.talk-saved-mark')).toHaveCount(0);

  // The reminder comes due: Talk shows it, and Done clears it but keeps it saved.
  await gg.db.exec(`update app_private.talk_saved set remind_at=now()-interval '1 minute'`);
  gg.use(member.eira);
  await page.goto('/talk');
  await page.getByRole('link',{name:'Saved, 1 reminder due'}).click();
  const row=page.getByRole('listitem').filter({hasText:'bring chairs Saturday'});
  await expect(row).toContainText('Reminder due');
  await capture(page,'talk-saved');
  await row.getByRole('button',{name:/^Done with the reminder/}).click();
  await expect(row).toContainText('Demo Group A board · Saved');
  await row.getByRole('link').click();
  await expect(msg).toBeVisible();
  await expect(msg.locator('.talk-saved-mark')).toHaveText('Saved');
 }finally{await gg.close();}
});
});

test('a small poll: make it, vote and change, names on tap, closing',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await page.getByRole('button',{name:'Make a poll'}).click();
  const sheet=page.getByRole('dialog',{name:'Make a poll'});
  await sheet.getByLabel('Question').fill('Fictional: which day suits?');
  await sheet.getByRole('textbox',{name:'Choice 1'}).fill('Saturday');
  await sheet.getByRole('textbox',{name:'Choice 2'}).fill('Sunday');
  await sheet.getByRole('button',{name:'Add a choice'}).click();
  await sheet.getByRole('textbox',{name:'Choice 3'}).fill('Monday');
  await sheet.getByRole('radio',{name:'In 1 week'}).check();
  await capture(page,'talk-poll-make');
  await sheet.getByRole('button',{name:'Send poll'}).click();
  await expect(sheet).toBeHidden();
  const msg=page.locator('.talk-msg').filter({hasText:'which day suits?'});
  const poll=msg.getByRole('group',{name:'Poll'});
  await expect(poll).toContainText('0 people voted · Choose one · Closes');

  // Ava votes, then changes her mind; one choice only.
  gg.use(member.ava);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await poll.getByRole('button',{name:/^Saturday/}).click();
  await expect(poll.getByRole('button',{name:'Saturday, 1 vote, your choice'})).toHaveAttribute('aria-pressed','true');
  await poll.getByRole('button',{name:/^Sunday/}).click();
  await expect(poll.getByRole('button',{name:'Sunday, 1 vote, your choice'})).toBeVisible();
  await expect(poll.getByRole('button',{name:'Saturday, 0 votes'})).toHaveAttribute('aria-pressed','false');

  gg.use(member.eira);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await poll.getByRole('button',{name:/^Sunday/}).click();
  await expect(poll).toContainText('2 people voted');
  await capture(page,'talk-poll');
  await poll.getByRole('button',{name:'Who voted'}).click();
  const names=page.getByRole('dialog',{name:'Who voted'});
  await expect(names.locator('section').filter({hasText:'Sunday'})).toContainText('Ava Example');
  await expect(names.locator('section').filter({hasText:'Sunday'})).toContainText('Eira Example');
  await names.getByRole('button',{name:'Close'}).click();
  await expect(names).toBeHidden();
  // Only the writer or a leader can close it.
  await msg.getByRole('button',{name:/Actions for/}).click();
  await expect(page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Close poll'})).toHaveCount(0);
  await page.keyboard.press('Escape');

  gg.use(member.gina);
  await page.goto('/talk');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  await msg.getByRole('button',{name:/Actions for/}).click();
  page.once('dialog',d=>void d.accept());
  await page.getByRole('dialog',{name:'Message actions'}).getByRole('button',{name:'Close poll'}).click();
  await expect(poll).toContainText('Closed');
  await expect(poll.getByRole('button',{name:/^Monday/})).toBeDisabled();

  // Choose any: two quick taps while the first vote is still saving keep both choices.
  await page.getByRole('button',{name:'Make a poll'}).click();
  await sheet.getByLabel('Question').fill('Fictional: what can you bring?');
  await sheet.getByRole('textbox',{name:'Choice 1'}).fill('Chairs');
  await sheet.getByRole('textbox',{name:'Choice 2'}).fill('Tables');
  await sheet.getByRole('checkbox',{name:'People can choose more than one'}).check();
  await sheet.getByRole('button',{name:'Send poll'}).click();
  await expect(sheet).toBeHidden();
  const any=page.locator('.talk-msg').filter({hasText:'what can you bring?'}).getByRole('group',{name:'Poll'});
  await expect(any).toContainText('Choose any');
  const slow=async(r:import('@playwright/test').Route)=>{await new Promise(res=>setTimeout(res,500));await r.fallback();};
  await page.route('**/api/talk/command',slow);
  await any.getByRole('button',{name:/^Chairs/}).click();
  await any.getByRole('button',{name:/^Tables/}).click();
  await expect(any.getByRole('button',{name:'Chairs, 1 vote, your choice'})).toBeVisible();
  await expect(any.getByRole('button',{name:'Tables, 1 vote, your choice'})).toBeVisible();
  await page.unroute('**/api/talk/command',slow);
  await page.reload();
  await expect(any.getByRole('button',{name:'Chairs, 1 vote, your choice'})).toBeVisible();
  await expect(any.getByRole('button',{name:'Tables, 1 vote, your choice'})).toBeVisible();
 }finally{await gg.close();}
});

test('send later: a scheduled post waits on the Scheduled page, goes out as the writer, and can be cancelled',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  const box=page.getByPlaceholder('Message Demo Group A');
  await expect(page.getByRole('button',{name:'Send later'})).toHaveCount(0);
  await box.fill('Fictional: choir practice moved to 6');
  await page.getByRole('button',{name:'Send later'}).click();
  const sheet=page.getByRole('dialog',{name:'Send later'});
  await expect(sheet).toContainText('choir practice moved to 6');
  await sheet.getByRole('radio',{name:'In 1 hour'}).check();
  await capture(page,'talk-schedule-sheet');
  await sheet.getByRole('button',{name:'Schedule',exact:true}).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('status').filter({hasText:/^Scheduled\. It goes out/})).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(page.locator('.talk-msg').filter({hasText:'choir practice moved to 6'})).toHaveCount(0);

  await box.fill('Fictional: cancel me');
  await page.getByRole('button',{name:'Send later'}).click();
  await sheet.getByRole('radio',{name:'Tomorrow morning, 9 AM'}).check();
  await sheet.getByRole('button',{name:'Schedule',exact:true}).click();
  await expect(sheet).toBeHidden();

  await page.goto('/talk');
  await page.getByRole('link',{name:'Scheduled, 2 waiting'}).click();
  const list=page.getByRole('list',{name:'Scheduled posts'});
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').first()).toContainText('Demo Group A board · Goes out');
  await capture(page,'talk-scheduled');
  await list.getByRole('button',{name:'Cancel Fictional: cancel me'}).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  // Nobody else sees it waiting; when it comes due it goes out as Gina's message.
  gg.use(member.ava);
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/^Scheduled/})).toHaveCount(0);
  await gg.db.exec(`update app_private.talk_scheduled set send_at=now()-interval '1 second'`);
  await gg.db.query('select app_private.talk_send_scheduled()');
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  const sent=page.locator('.talk-msg').filter({hasText:'choir practice moved to 6'});
  await expect(sent).toContainText('Gina Example');
 }finally{await gg.close();}
});

test('duty department space: the next service, a live cover card with I can cover, the week, and the Sunday switch',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.ben,path:'/talk'});
 const M=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
 const DEPT='66666666-6666-4666-8666-000000000001',S1='dddddddd-dddd-4ddd-8ddd-000000000001';
 try{
  // Made up: Worship Duty open, Ava and Ben in Usher Brothers (trained for Usher #1 and #2), Gina leads it.
  await gg.db.exec(`
   insert into app_private.app_modules(module_key,display_name,short_name,route_path,status,approved_at)
    select 'worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day' where not exists(select 1 from app_private.app_modules where module_key='worship-duty');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason)
    values('${M(member.gina)}',(select id from app_private.app_modules where module_key='worship-duty'),'manager',now()-interval '1 day','Disposable fictional test grant');
   insert into public.departments(id,name) values('${DEPT}','Fictional Ushers') on conflict do nothing;
   update app_private.worship_departments set department_id='${DEPT}' where department_key='Usher Brothers';
   delete from public.department_memberships;
   insert into public.department_memberships(member_id,department_id,started_at) values('${M(member.ava)}','${DEPT}',now()-interval '1 day'),('${M(member.ben)}','${DEPT}',now()-interval '1 day');
   insert into app_private.worship_qualifications(member_id,duty_id) select m,d from unnest(array['${M(member.ava)}','${M(member.ben)}']::uuid[]) m cross join unnest(array['usher_1','usher_2']) d;
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${M(member.gina)}','department_manager','${DEPT}',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values('${S1}','Third Day','Evening',now()+interval '2 days',now()+interval '2 days 2 hours','published');
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S1}','usher_1','${M(member.ava)}');
   -- Ava says she can't make it and opens the duty for cover (as My Week does).
   insert into app_private.worship_requests(id,service_id,duty_id,requested_by,assignment_version) values('dddddddd-dddd-4ddd-8ddd-0000000000aa','${S1}','usher_1','${M(member.ava)}',1);
   insert into app_private.worship_cover_requests(request_id,cover_open,reason) values('dddddddd-dddd-4ddd-8ddd-0000000000aa',true,'travel');
   select app_private.talk_post_card(s.id,'week',null,null,(now() at time zone 'America/Los_Angeles')::date) from app_private.talk_spaces s where s.kind='department' and s.department_key='Usher Brothers';`);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Duty departments'})).toBeVisible();
  await page.getByRole('link',{name:/Usher Brothers team/}).click();
  await expect(page.getByRole('heading',{name:'Usher Brothers team'})).toBeVisible();
  await expect(page.getByText('Members of this department and its leaders can read this.')).toBeVisible();
  await expect(page.getByRole('region',{name:'Next service'})).toContainText('Next: Third Day Evening');
  await expect(page.getByRole('region',{name:'Next service'})).toContainText('3 open places');
  await expect(page.getByLabel("Post this week's services every Sunday")).toHaveCount(0);
  const card=page.getByRole('group',{name:'Usher #1 needs cover'});
  await expect(card).toContainText('Usher Brothers · Third Day Evening');
  await expect(card).not.toContainText('Ava');
  await expect(card).not.toContainText('travel',{ignoreCase:true});
  const week=page.getByRole('group',{name:'This week in Usher Brothers'});
  await expect(week).toContainText('3 open places');
  await capture(page,'talk-department');
  await card.getByRole('button',{name:'I can cover'}).click();
  await expect(card).toContainText('You offered. The leader will choose.');
  await card.getByRole('button',{name:'Take back'}).click();
  await expect(card.getByRole('button',{name:'I can cover'})).toBeVisible();
  await card.getByRole('button',{name:'I can cover'}).click();
  await expect(card).toContainText('You offered.');

  // Ava, still on the duty, sees the card without the button.
  gg.use(member.ava);
  await page.reload();
  await expect(card).toBeVisible();
  await expect(card.getByRole('button',{name:'I can cover'})).toHaveCount(0);

  // Gina leads the department: she switches the Sunday post off; the leader settles the duty and the card says so.
  gg.use(member.gina);
  await page.reload();
  const weekly=page.getByLabel("Post this week's services every Sunday");
  await expect(weekly).toBeChecked();
  await weekly.uncheck();
  await expect(weekly).not.toBeChecked();
  await page.reload();
  await expect(page.getByLabel("Post this week's services every Sunday")).not.toBeChecked();
  await gg.db.exec(`update app_private.worship_requests set status='closed',resolved_at=now() where id='dddddddd-dddd-4ddd-8ddd-0000000000aa'`);
  await page.reload();
  await expect(page.getByRole('group',{name:'Usher #1 is covered'})).toBeVisible();
  // Cara is not in the department: it is not in her Talk.
  gg.use(member.cara);
  await page.goto('/talk');
  await expect(page.getByRole('link',{name:/Demo Group/}).first()).toBeVisible();
  await expect(page.getByRole('link',{name:/Usher Brothers team/})).toHaveCount(0);
 }finally{await gg.close();}
});

test('conversation controls fit a crowded phone and keep a failed attachment identifiable',async({page})=>{
 await page.setViewportSize({width:320,height:650});
 const fixture=await openGroupGoals(page,{as:member.isla,path:'/talk'});
 try{
  await page.getByRole('link',{name:/Demo Group A board/}).click();
  const empty=page.locator('.talk > .talk-empty-box');
  await expect(empty).toHaveText('No messages yet.');
  expect(await empty.evaluate(node=>getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  const composer=page.locator('.talk-dock .talk-composer');
  const draft=composer.getByPlaceholder('Message Demo Group A');
  await draft.fill('Fictional setup update');
  await draft.focus();
  await expect(draft).toBeFocused();
  await expect(composer.getByRole('button',{name:'Send later'})).toBeVisible();
  await composer.getByRole('button',{name:'Send later'}).click();
  const schedule=page.getByRole('dialog',{name:'Send later'});
  const choices=schedule.getByRole('group',{name:'When to send'});
  await expect(choices.getByRole('radio',{name:'Tomorrow morning, 9 AM'})).toBeChecked();
  const timeRow=choices.getByText('Tomorrow morning, 9 AM',{exact:true}).locator('xpath=ancestor::label');
  expect((await timeRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.evaluate(()=>document.documentElement.style.setProperty('--lvz-text-md','32px'));
  const [row,caption]=await Promise.all([
   timeRow.boundingBox(),timeRow.getByText('Tomorrow morning, 9 AM',{exact:true}).boundingBox(),
  ]);
  expect(row!.height).toBeGreaterThanOrEqual(caption!.height);
  await page.evaluate(()=>document.documentElement.style.removeProperty('--lvz-text-md'));
  await schedule.getByRole('radio',{name:'Pick a time'}).check();
  await expect(schedule.getByLabel('Date and time')).toBeVisible();
  await schedule.getByRole('button',{name:'Cancel'}).click();
  await expect(draft).toHaveValue('Fictional setup update');
  await page.route('**/__test-upload/**',route=>route.fulfill({status:503}));
  const name='Fictional-setup-file-with-a-long-name.png';
  await composer.locator('input[type=file]').setInputFiles({name,mimeType:'image/png',buffer:PNG});
  const attachments=composer.getByRole('list',{name:'Attachments'});
  await expect(attachments.getByText(name,{exact:true})).toBeVisible();
  await expect(attachments.getByText('Upload failed')).toBeVisible();
  const remove=attachments.getByRole('button',{name:'Remove '+name});
  await expect(remove).toBeVisible();
  for(const control of await composer.getByRole('button').all()){
   const box=(await control.boundingBox())!;
   expect(box.width).toBeGreaterThanOrEqual(44);
   expect(box.x+box.width).toBeLessThanOrEqual(321);
  }
  await remove.press('Enter');
  await expect(composer.getByRole('button',{name:'Add pictures or files'})).toBeFocused();
  await expect(draft).toHaveValue('Fictional setup update');
  await composer.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByRole('button',{name:/Actions for/}).click();
  const actions=page.getByRole('dialog',{name:'Message actions'});
  await expect(actions.getByRole('heading',{name:'Message actions'})).toBeVisible();
  const reactions=actions.getByRole('group',{name:'React'});
  for(const control of await reactions.getByRole('button').all()){
   const box=(await control.boundingBox())!;
   expect(box.width).toBeGreaterThanOrEqual(44);
   expect(box.x+box.width).toBeLessThanOrEqual(321);
  }
  await page.keyboard.press('Escape');
  await expect(actions).toBeHidden();
  await expect(page.getByRole('button',{name:/Actions for/})).toBeFocused();
 }finally{await fixture.close();}
});
