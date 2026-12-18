import {expect,test} from '@playwright/test';
import {member,openManage} from './mothers-love-fixture';

// The Mother's Love TV on lvz.app: the old 11-screen renderer fed by this app's records (fictional only).
test.use({viewport:{width:1280,height:720}});
test('the TV shows published recognitions, never senders or waiting ones, and goes calm in Quiet',async({page})=>{
 const ml=await openManage(page,{as:member.gina,path:'/mothers-love/tv'});
 try{
  await ml.send(1,{ids:[2]});await ml.send(2,{held:true});
  await ml.open();
  const tv=page.frameLocator('iframe[title="The Words of Mother\'s Love"]');
  await expect(tv.locator('#tv')).toBeVisible();
  await expect(tv.locator('.brand')).toContainText('MOTHER');
  await expect(tv.locator('body')).toContainText('Fictional Recipient 1',{timeout:15000});
  await expect(tv.locator('.qr-url')).toHaveText('lvz.app/mothers-love');
  await expect(tv.locator('#qr')).toHaveAttribute('src',/^data:image\/png;base64,/);
  const text=await tv.locator('body').innerText();
  expect(text).not.toContain('Fictional Sender');
  expect(text).not.toContain('Fictional Recipient 2');
  await expect(page.locator('audio')).toHaveCount(0); // no song file in this test server: the TV still runs, silently
  await expect(page.locator('.app-frame-header')).toHaveCount(0);
  await ml.db.exec("update app_private.ml_settings set mode='quiet'");
  await expect(page.locator('main.ml-tv')).toHaveAttribute('data-status','quiet',{timeout:12000});
  await expect(tv.locator('body')).not.toContainText('Fictional Recipient 1',{timeout:12000});
 }finally{await ml.close();}
});

test('only lvz.app may frame the TV; every other page refuses framing',async({request})=>{
 const tv=await request.get('/mothers-love/tv/renderer.html');
 expect(tv.headers()['content-security-policy']).toContain("frame-ancestors 'self'");
 const other=await request.get('/mothers-love');
 expect(other.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});
