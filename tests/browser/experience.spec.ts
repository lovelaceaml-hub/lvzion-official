import{test,expect}from'@playwright/test';
const uid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
test('new phone home provides Today, Week and 42-cell Calendar views',async({page})=>{
 await page.goto('/experience-preview');
 await expect(page.getByRole('heading',{name:/^Good (morning|afternoon|evening), /})).toBeVisible();
 await expect(page.getByText('Example Activity 01').first()).toBeVisible();
 await page.getByRole('button',{name:'Week',exact:true}).click();
 await expect(page.getByRole('heading',{name:'This week'})).toBeVisible();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Calendar',exact:true}).click();
 await expect(page.locator('.lvz-day')).toHaveCount(42);
 await page.getByRole('button',{name:'Next month'}).click();
 await page.getByRole('button',{name:'Previous month'}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('sample event details use a native bottom sheet and clearly disclaim fictional data',async({page})=>{
 await page.goto('/experience-preview');
 await page.locator('.lvz-activity').first().click();
 await expect(page.getByRole('dialog',{name:'Activity details'})).toBeVisible();
 await expect(page.getByText(/Sample-only content/)).toBeVisible();
 await page.getByRole('button',{name:'Close activity'}).click();
 await expect(page.getByRole('dialog',{name:'Activity details'})).toBeHidden();
});
test('central Apps switcher pins, reorders and opens only fictional concepts',async({page})=>{
 await page.goto('/experience-preview');
 await page.getByRole('button',{name:'Open apps'}).click();
 const dialog=page.getByRole('dialog',{name:'Apps',exact:true});
 await expect(dialog).toBeVisible();
 await expect(dialog.getByText(/not approved official apps/)).toBeVisible();
 await dialog.getByRole('button',{name:'Pin Example Module C'}).click();
 await dialog.getByRole('button',{name:'Edit favorites'}).click();
 await dialog.getByRole('button',{name:'Move Example Module C up'}).click();
 await expect(dialog.getByText('2. Example Module C')).toBeVisible();
 await dialog.getByRole('button',{name:'Close apps'}).click();
 await expect(page.locator('.lvz-favorite-grid')).toContainText('Example Module C');
 await page.locator('.lvz-favorite-item').filter({hasText:'Example Module C'}).click();
 await expect(page.getByRole('dialog',{name:'App concept landing'})).toBeVisible();
 await expect(page.getByText(/No official app has been selected/)).toBeVisible();
});
test('notifications are scope-derived and hide request names or contact details',async({page})=>{
 await page.goto('/experience-preview');
 await page.getByRole('button',{name:'Notifications'}).click();
 await expect(page.getByText('Account request needs verification')).toBeVisible();
 await expect(page.locator('.lvz-notice-list')).not.toContainText('Isla Example');
 await expect(page.locator('.lvz-notice-list')).not.toContainText('@example.invalid');
 await page.getByRole('button',{name:/Account request needs verification/}).click();
 await expect(page.getByRole('heading',{name:'Manage',level:1,exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:/Open management tools/})).toBeVisible();
});
test('ordinary member cannot access Manage or other groups through shell',async({page})=>{
 await page.goto('/experience-preview');
 await page.getByLabel('Fictional home identity').selectOption(uid(107));
 await expect(page.getByRole('button',{name:/Manage/})).toHaveCount(0);
 await page.getByRole('button',{name:'Notifications'}).click();
 await expect(page.getByRole('heading',{name:'No actions needed'})).toBeVisible();
 await expect(page.locator('.lvz-notifications')).not.toContainText('Isla Example');
});
test('live member shell fails closed without approved authenticated deployment',async({page})=>{
 await page.goto('/members');
 await expect(page.getByText(/Sign in to continue|Member workspace unavailable|Sign in required/)).toBeVisible();
 await expect(page.locator('.lvz-activity')).toHaveCount(0);
});
test('member roster preview links to Home and opens the fictional profile from its menu',async({page})=>{
 await page.goto('/member-preview');
 await page.getByRole('link',{name:'Preview Home and My Week →',exact:true}).click();
 await expect(page).toHaveURL('/experience-preview');
 await expect(page.getByRole('heading',{name:/^Good (morning|afternoon|evening), /})).toBeVisible();
 await expect(page.getByText('Fictional content only. No official activities or apps are connected.')).toBeVisible();

 await page.getByRole('button',{name:'Open menu'}).click();
 await page.getByRole('dialog',{name:'Menu'}).getByRole('link',{name:'My profile',exact:true}).click();
 await expect(page).toHaveURL('/member-preview?tab=profile');
 await expect(page.getByRole('heading',{name:'My profile',level:1,exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Eira Example',exact:true})).toBeVisible();
 await expect(page.getByText('Demo Age Category / Demo Group A / Demo Unit A1',{exact:true})).toBeVisible();
});

test('member roster preview opens the group-scoped directory from a deep link',async({page})=>{
 await page.goto('/member-preview?tab=people');
 await expect(page.getByRole('heading',{name:'Member directory',level:1,exact:true})).toBeVisible();
 const navigation=page.getByRole('navigation',{name:'Member navigation'});
 await expect(navigation.getByRole('button',{name:'My Group',exact:true})).toHaveAttribute('aria-current','page');
 const directory=page.getByRole('region',{name:'Your group directory'});
 await expect(directory.getByText('Ben Example',{exact:true})).toBeVisible();
 await expect(directory.getByText('Cara Example',{exact:true})).toHaveCount(0);
 await page.getByRole('searchbox',{name:'Find a name'}).fill('Ben');
 await expect(directory.getByRole('listitem')).toHaveCount(1);
 await expect(directory.getByText('Ben Example',{exact:true})).toBeVisible();
});

test('Apps keeps search results and favorite actions in reach on a narrow phone',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/experience-preview');
 await page.getByRole('button',{name:'Open apps'}).click();
 const sheet=page.getByRole('dialog',{name:'Apps',exact:true});
 const search=sheet.getByRole('searchbox',{name:'Find an app'});
 await search.fill('Example Module C');
 await expect(sheet.getByRole('listitem')).toHaveCount(1);
 await expect(sheet.getByRole('status')).toHaveText('1 app');
 await expect(sheet.getByRole('button',{name:'Pin Example Module C'})).toBeEnabled();
 await search.fill('No such app');
 await expect(sheet.getByText('No matching apps.')).toBeVisible();
 expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await sheet.getByRole('button',{name:'Close apps'}).click();
 await expect(sheet).toBeHidden();
});
