import {expect, test, type Page} from '@playwright/test';
import QRCode from 'qrcode';

const concert = {id:'fictional', title:'Fictional concert', date:'2030-12-06'};
const guest = {id:'fixture', name:'Example Guest', partySize:1, checkedInAt:null, vip:false};
const status = {event:concert, expected:1, arrived:0, guests:[guest], station:'Fictional Lobby'};

async function openStation(page: Page) {
  await page.route('**/api/qr/session', route => route.fulfill({json:{station:status.station}}));
  await page.goto('/qr');
  for (const digit of ['1', '2', '3', '4']) await page.getByRole('button', {name:digit, exact:true}).click();
  await page.getByRole('button', {name:'Unlock', exact:true}).click();
}

test('pauses stale check-in and verifies attendance again after reconnecting', async ({page}) => {
  let available = true;
  let posts = 0;
  await page.route('**/api/qr/station', route => {
    if (route.request().method() === 'POST') {
      posts++;
      return route.fulfill({json:{result:'already', name:guest.name, checkedInAt:'2030-12-06T19:45:00Z'}});
    }
    return available ? route.fulfill({json:status}) : route.fulfill({status:503, json:{}});
  });
  await page.setViewportSize({width:320, height:568});
  await openStation(page);
  await expect(page.getByText('Dec 6, 2030')).toBeVisible();
  const button = page.getByRole('button', {name:'Check in Example Guest'});
  await expect(button).toBeEnabled();

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', {configurable:true, value:false});
    window.dispatchEvent(new Event('offline'));
  });
  await expect(page.getByText('Offline. Check-in is paused. Showing last known attendance.')).toBeVisible();
  await expect(button).toBeDisabled();
  expect(posts).toBe(0);

  available = false;
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', {configurable:true, value:true});
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByText(/could not verify live check-in/)).toBeVisible();
  await expect(button).toBeDisabled();
  available = true;
  await page.getByRole('button', {name:'Refresh status'}).click();
  await expect(button).toBeEnabled();
  await button.focus();
  await page.keyboard.press('Enter');
  const welcome = page.getByRole('button', {name:/Already checked in at/});
  await expect(welcome).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  expect(posts).toBe(1);
});

test('starts scanning when an event opens and decodes after the native detector rejects', async ({page}) => {
  const code = 'https://example.invalid/concert/ticket/fictional';
  const imageUrl = await QRCode.toDataURL(code);
  await page.addInitScript(url => {
    Object.defineProperty(window, 'BarcodeDetector', {
      value:class { async detect() { throw new Error('Native QR detection unavailable'); } },
    });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value:async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 320;
      const context = canvas.getContext('2d')!;
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => context.drawImage(image, 0, 0, 320, 320), 100);
      const [track] = stream.getTracks();
      const stop = track.stop.bind(track);
      track.stop = () => { clearInterval(timer); stop(); };
      return stream;
    }});
  }, imageUrl);
  let open = false;
  await page.route('**/api/qr/station', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:{...status, event:open ? concert : null}});
    expect(route.request().postDataJSON()).toEqual({action:'scan', code});
    return route.fulfill({json:{result:'other_event'}});
  });
  await openStation(page);
  await expect(page.getByText('No event is open for check-in right now.')).toBeVisible();
  await expect(page.getByRole('region', {name:'Scan a ticket'})).toHaveCount(0);
  open = true;
  await page.getByRole('button', {name:'Refresh status'}).click();
  await expect(page.getByRole('button', {name:/Ticket for another event/})).toBeVisible();
});
