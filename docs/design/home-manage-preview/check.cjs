const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {chromium} = require('playwright');
const base = pathToFileURL(join(__dirname,'app.html'));
const index = pathToFileURL(join(__dirname,'index.html'));
const out = process.argv[2] || tmpdir();
(async () => {
  const browser = await chromium.launch({executablePath:process.env.LVZ_PREVIEW_CHROMIUM,args:['--use-mock-keychain','--password-store=basic']});
  let cases = 0;
  const errors = [];
  const external = [];
  const page = await browser.newPage({reducedMotion:'reduce'});
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
  const open = async (params = {}) => {
    const url = new URL(base);
    url.search = new URLSearchParams(params);
    await page.goto(url.href);
    await page.locator('h1').waitFor();
    return page;
  };
  const title = async expected => assert.equal(await page.locator('h1').innerText(),expected);
  const geometry = async () => {
    const misses = await page.evaluate(() => [...document.querySelectorAll('button.icon:not([disabled])')].filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width < 43.5 || rect.height < 43.5;
    }).map(el => el.getAttribute('aria-label')));
    assert.deepEqual(misses,[]);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  for (const [label,width,height,device] of [['outer',466,678,'touch'],['inner',669,951,'touch'],['outer-side',678,466,'touch'],['inner-side',951,669,'touch'],['phone',375,812,'touch'],['narrow',320,640,'touch'],['desktop',1200,820,'mouse']]) {
    await page.setViewportSize({width,height});
    for (const mode of ['before','after']) for (const role of ['member','leader']) {
      await open({mode,role,device});
      await title(mode === 'before' ? 'Good afternoon, Avery.' : 'Home');
      await geometry();
      const rail = await page.locator('#dock').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      assert.equal(rail,label.endsWith('-side') ? 1 : 4);
      if ((['outer','inner'].includes(label) || (mode === 'after' && ['desktop','phone'].includes(label))) && (role === 'member' || ['outer','inner'].includes(label))) {
        await page.screenshot({path:join(out,label+'-'+role+'-'+mode+'.png')});
      }
      if (role === 'leader') {
        await page.getByRole('link',{name:/To review/}).click();
        if (['outer','inner'].includes(label)) {
          await page.screenshot({path:join(out,label+'-manage-'+mode+'.png')});
        }
        if (mode === 'before') await page.getByRole('button',{name:'Open management tools'}).click();
        await page.getByRole('link',{name:'Placement',exact:true}).click();
        await title('Placement');
      } else {
        await page.getByRole('link',{name:/My Week/}).click();
        await title('My Week');
        assert.equal(await page.getByRole('heading',{name:'My Week',exact:true}).count(),1);
      }
      cases++;
    }
    await open({mode:'after',role:'leader',device,theme:'dark',scale:'200'});
    await geometry();
    await page.getByRole('link',{name:/To review/}).click();
    await geometry();
    await page.getByRole('link',{name:'Placement',exact:true}).click();
    await title('Placement');
    cases++;
  }
  await page.setViewportSize({width:466,height:678});
  for (const [role,route,expected] of [
    ['signed-out','/members/manage?tab=manage&view=duplicates','Sign in'],
    ['member','/members/manage?tab=week','My Week'],
    ['member','/members/manage?tab=people','Member directory'],
    ['member','/members/manage?tab=profile','Profile'],
    ['member','/members/manage?tab=manage','Access unavailable'],
    ['leader','/members/manage?tab=manage&view=placement','Placement'],
    ['leader','/members/manage?tab=manage&view=drive','Match list'],
    ['leader','/members/manage?tab=manage&view=duplicates','Access unavailable'],
    ['unassigned','/members/manage?tab=people','Access unavailable'],
    ['unassigned','/modules/study-rooms','Study Rooms'],
    ['manager','/modules/worship-duty?tab=manage','Worship Duty'],
    ['manager','/members/manage?tab=manage&view=placement','Access unavailable'],
    ['owner','/members/manage?tab=manage&view=duplicates','Duplicates'],
    ['owner','/settings/apps','Open, pause or retire apps'],
    ['member','/settings/apps','Access unavailable']
  ]) {
    await open({role,route}); await title(expected); cases++;
  }
  await open();
  for (const label of ['Next duty','Rooms free now','Mother’s Love']) {
    await page.getByRole('button',{name:'Hide ' + label, exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'Hide ' + label, exact:true}).click();
    assert.equal(await page.getByRole('heading',{name:label,exact:true}).count(),0);
  }
  await page.getByRole('button',{name:'Undo hide'}).click();
  assert.equal(await page.getByRole('heading',{name:'Mother’s Love',exact:true}).count(),1);
  await page.getByRole('button',{name:'Menu',exact:true}).click();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await page.getByRole('link',{name:/Home cards/}).click();
  await page.getByRole('checkbox',{name:'Rooms free now'}).check();
  await page.getByRole('link',{name:'Back to Home'}).click();
  assert.equal(await page.getByRole('heading',{name:'Rooms free now',exact:true}).count(),1);
  assert.equal(await page.getByRole('heading',{name:'Next duty',exact:true}).count(),0);
  await page.goBack();
  await title('Home cards');
  cases++;
  await open({route:'/members/manage?tab=week&apps=1'});
  await title('My Week');
  await page.getByRole('button',{name:'Pin Contacts',exact:true}).click();
  await page.getByRole('button',{name:'Move Contacts earlier',exact:true}).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')),'Apps');
  await page.getByRole('link',{name:'LV Zion, go to Home'}).click();
  assert.equal(await page.getByRole('link',{name:'Contacts',exact:true}).count(),1);
  await page.getByRole('button',{name:/Little Assistant, 1 item/}).click();
  assert.equal(await page.getByRole('dialog').count(),1);
  await page.setViewportSize({width:669,height:951});
  await page.locator('#littleSide').waitFor({state:'visible'});
  assert.equal(await page.getByRole('dialog').count(),0);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#littleSide').isVisible(),false);
  cases++;
  for (const scenario of ['empty','loading','error']) {
    await open({scenario});
    assert.equal(await page.getByRole('heading',{name:'Rooms free now',exact:true}).count(),0);
    if (scenario !== 'empty') {
      await page.getByRole('button',{name:scenario === 'error' ? 'Retry activity' : 'Finish loading'}).click();
      assert.equal(await page.getByRole('heading',{name:'Rooms free now',exact:true}).count(),1);
    }
    cases++;
  }
  await page.setViewportSize({width:1280,height:1000});
  await page.goto(index.href);
  const after = page.frameLocator('#after iframe');
  await after.getByRole('heading',{name:'Home',exact:true}).waitFor();
  await page.getByRole('button',{name:'Compare'}).click();
  await page.frameLocator('#before iframe').getByRole('heading',{name:'Good afternoon, Avery.'}).waitFor();
  await page.locator('#item').selectOption('manage');
  await after.getByRole('heading',{name:'Manage',exact:true}).waitFor();
  await page.getByRole('button',{name:'Keep After'}).click();
  assert.match(await page.locator('#status').innerText(),/Keep After/);
  await page.reload();
  await page.locator('#item').selectOption('manage');
  assert.match(await page.locator('#status').innerText(),/Keep After/);
  await page.getByRole('button',{name:'Reopen'}).click();
  assert.match(await page.locator('#status').innerText(),/Pending/);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.match(await page.locator('#status').innerText(),/Keep After/);
  await page.getByRole('button',{name:'Reopen'}).click();
  cases++;
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log(cases + ' focused browser cases passed, no uncaught exceptions or HTTP requests');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
