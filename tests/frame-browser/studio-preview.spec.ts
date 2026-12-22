import {expect, test} from '@playwright/test';
import {card, contactsApi} from './contacts-fixture';

const path = '/modules/contacts';
const hash = '#lvz-studio=' + Buffer.from(JSON.stringify({
 v: 1, path, theme: 'dark', density: 'comfortable', scale: 120, accent: 'teal', layout: 'auto',
})).toString('base64url');

test('a denied preview leaves the normal frame and launch URL intact', async ({page}) => {
 await contactsApi(page, []);
 await page.route('**/api/studio/owner', route => route.fulfill({status:403, json:{owner:false}}));
 const check = page.waitForResponse('**/api/studio/owner');
 await page.goto(path + hash);
 expect((await check).status()).toBe(403);
 await expect(page.getByText('Read-only preview')).toHaveCount(0);
 await expect(page).toHaveURL(new RegExp(hash + '$'));
});

test('verified preview applies tokens, blocks actions and restores the live frame', async ({page}) => {
 await contactsApi(page, [card(1)]);
 let owner = true;
 await page.route('**/api/studio/owner', route => route.fulfill({status:owner ? 200 : 403, json:{owner}}));
 await page.goto(path + '?view=today' + hash);
 const exit = page.getByRole('button', {name:'Exit read-only Studio preview'});
 await expect(exit).toBeVisible();
 await expect(page).toHaveURL(/\/modules\/contacts\?view=today$/);
 await expect(page.locator('html')).toHaveAttribute('data-lvz-scheme', 'dark');
 const frame = page.locator('.app-frame');
 await expect(frame).toHaveAttribute('data-studio-density', 'comfortable');
 expect(await frame.evaluate(el => getComputedStyle(el).getPropertyValue('--lvz-text-md').trim())).toBe('calc(16px * 1.2)');
 const people = page.getByRole('navigation', {name:'Main navigation'}).getByRole('button', {name:'People', exact:true});
 await people.click();
 await expect(page.getByRole('heading', {name:'Today', exact:true})).toBeVisible();
 await exit.click();
 await expect(exit).toHaveCount(0);
 await expect(page.locator('html[data-lvz-scheme]')).toHaveCount(0);
 await people.click();
 await expect(page.getByRole('heading', {name:'People', exact:true})).toBeVisible();

 await page.evaluate(hash => { location.hash = hash; }, hash);
 await expect(exit).toBeVisible();
 owner = false;
 await page.evaluate(() => window.dispatchEvent(new Event('focus')));
 await expect(exit).toHaveCount(0);
 await expect(page.locator('html[data-lvz-scheme]')).toHaveCount(0);
});

test('the real Apps sheet can be compared in place', async ({page}) => {
 await contactsApi(page, []);
 await page.route('**/api/studio/owner', route => route.fulfill({json:{owner:true}}));
 await page.goto(path + '?apps=1' + hash);
 const apps = page.getByRole('dialog', {name:'Apps', exact:true});
 await expect(apps).toBeVisible();
 const exit = apps.getByRole('button', {name:'Exit read-only Studio preview'});
 await expect(exit).toBeVisible();
 await expect(page).toHaveURL(/\/modules\/contacts$/);
 await exit.click();
 await expect(apps).toBeVisible();
 await apps.getByRole('button', {name:'Close apps'}).click();
 await expect(apps).not.toBeVisible();
});

test('preview clears on client navigation, including when Back restores the URL', async ({page}) => {
 await contactsApi(page, []);
 await page.route('**/api/studio/owner', route => route.fulfill({json:{owner:true}}));
 await page.goto(path + hash);
 const exit = page.getByRole('button', {name:'Exit read-only Studio preview'});
 await expect(exit).toBeVisible();
 await page.evaluate(() => history.pushState(null, '', '/modules/announcements'));
 await expect(page.locator('.app-frame')).toHaveAttribute('data-route', '/modules/announcements');
 await expect(exit).toHaveCount(0);
 await expect(page.locator('html[data-lvz-scheme]')).toHaveCount(0);
 await page.goBack();
 await expect(page).toHaveURL(/\/modules\/contacts$/);
 await expect(exit).toHaveCount(0);
});
