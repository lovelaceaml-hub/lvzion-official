// Invite several members, on the fictional /member-preview (no email is sent).
import {expect,test} from '@playwright/test';

test('invitations wait for a valid email and go out once',async({page})=>{
 await page.goto('/member-preview');
 await page.getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Access',exact:true}).click();
 const invites=page.locator('section').filter({has:page.getByRole('heading',{name:'Member invitations',exact:true})});
 await invites.getByText('Invite several members').click();
 const emails=invites.getByLabel(/^Personal email for /);
 await emails.first().fill('not-an-email');
 await expect(invites.getByRole('button',{name:'Simulate 0 invitations'})).toBeDisabled();
 await emails.first().fill('first@example.invalid');
 await invites.getByLabel('Reason for these invitations').fill('Verified in person, fictional');
 await expect(invites.getByRole('button',{name:'Simulate 1 invitation'})).toBeEnabled();
 await invites.getByRole('button',{name:'Simulate 1 invitation'}).click();
 await expect(invites.getByRole('status').last()).toContainText('Simulated 1');
 await expect(invites.getByRole('button',{name:'Simulate 0 invitations'})).toBeDisabled();
});
