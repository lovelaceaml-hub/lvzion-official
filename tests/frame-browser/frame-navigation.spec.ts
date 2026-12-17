import {test,expect} from '@playwright/test';
test('Contacts uses shared actions and keeps its privacy guard',async({page})=>{
 let denied=false;
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await page.route('**/api/contacts/workspace',r=>r.fulfill(denied?{status:403,json:{error:'Denied'}}:{json:{memberId:'fictional-owner',contacts:[],nextCursor:null}}));
 await page.route('**/api/contacts/agenda',r=>r.fulfill({json:[]}));
 await page.goto('/modules/contacts');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(page.getByRole('banner')).toContainText('Contacts');
 await expect(nav.getByRole('button',{name:'Contacts',exact:true})).toBeEnabled();
 await nav.getByRole('button',{name:'Follow-ups',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Your assigned follow-ups'})).toBeVisible();
 await nav.getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Overview',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Your contacts at a glance'})).toBeVisible();
 await page.getByRole('banner').getByRole('button',{name:'Open apps'}).click();
 await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toContainText('No apps are currently available');
 await page.keyboard.press('Escape');
 denied=true;
 await nav.getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Reload',exact:true}).click();
 await expect(nav.getByRole('button',{name:'Contacts',exact:true})).toBeDisabled();
 await expect(page.getByRole('heading',{name:'Your contacts at a glance'})).toHaveCount(0);
});

test('an agenda denial clears a workspace loaded just before access ended',async({page})=>{
 await page.route('**/api/contacts/workspace',r=>r.fulfill({json:{memberId:'fictional-owner',contacts:[],nextCursor:null}}));
 await page.route('**/api/contacts/agenda',r=>r.fulfill({status:403,json:{error:'Access ended'}}));
 await page.goto('/modules/contacts');
 // Next.js keeps its own empty alert for page changes, so name the Contacts one.
 await expect(page.getByRole('alert').filter({hasText:'Contacts'})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Contacts',exact:true})).toBeDisabled();
});
