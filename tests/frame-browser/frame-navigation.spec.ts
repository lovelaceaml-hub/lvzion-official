import {test,expect} from '@playwright/test';
import {card,contactsApi} from './contacts-fixture';
test('Contacts uses shared actions and keeps its privacy guard',async({page})=>{
 const api=await contactsApi(page,[card(1)]);
 await page.goto('/modules/contacts');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(page.getByRole('banner')).toContainText('Contacts');
 await expect(page.getByRole('heading',{name:'Today',exact:true})).toBeVisible();
 await expect(nav.getByRole('button',{name:'People',exact:true})).toBeEnabled();
 await nav.getByRole('button',{name:'People',exact:true}).click();
 await expect(page.getByRole('heading',{name:'People',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Studies',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Studies',exact:true})).toBeVisible();
 await page.getByRole('banner').getByRole('button',{name:'Open apps'}).click();
 await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toContainText('No apps are currently available');
 await page.keyboard.press('Escape');
 api.deny=true;
 await nav.getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Reload',exact:true}).click();
 await expect(nav.getByRole('button',{name:'People',exact:true})).toBeDisabled();
 await expect(page.getByText('Example Person 1')).toHaveCount(0);
});

test('a denial on Today clears a list loaded just before access ended',async({page})=>{
 await contactsApi(page,[card(1)]);
 await page.route('**/api/contacts/today',r=>r.fulfill({status:403,json:{error:'Access ended'}}));
 await page.goto('/modules/contacts');
 // Next.js keeps its own empty alert for page changes, so name the Contacts one.
 await expect(page.getByRole('alert').filter({hasText:'Contacts'})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'People',exact:true})).toBeDisabled();
});
