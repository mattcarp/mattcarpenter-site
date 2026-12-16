import { test, expect } from '@playwright/test';

for (const width of [375, 768, 1440]) {
  test('briefing setup at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/briefings/#alerts');
    await expect(page.getByText('Daily alerts', { exact: true })).toBeVisible({timeout:3000});
    await expect(page.locator('#steps')).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path: '../setup-' + width + '.png'});
    expect(errors).toEqual([]);
  });
}

test('permission follows the button and pairing requires a server receipt', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'standalone',{value:true});
    Object.defineProperty(window,'Notification',{value:{requestPermission:async ()=>'granted'}});
    Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>{},ready:Promise.resolve({
      pushManager:{getSubscription:async()=>null,subscribe:async()=>({endpoint:'test'})}
    })}});
  });
  let attempts = 0;
  await page.route('https://briefs.91-99-2-222.sslip.io/**', route => {
    const key = route.request().url().endsWith('/key');
    return route.fulfill({status:key ? 200 : ++attempts === 1 ? 403 : 201,
      headers:{'Access-Control-Allow-Origin':'*'},json:key ? {key:'AAAA'} : {paired:true}});
  });
  await page.goto('/briefings/#alerts');
  await page.getByLabel('Pairing code').fill('1234567890');
  await page.getByRole('button',{name:'Enable alerts'}).click();
  await expect(page.locator('#result')).toContainText('Check the code');
  await page.getByRole('button',{name:'Enable alerts'}).click();
  await expect(page.locator('#result')).toContainText('paired');
});

test('the service worker requests silence and opens only the article URL', async ({page}) => {
  await page.goto('/briefings/');
  const result = await page.evaluate(async () => {
    const source = await (await fetch('/briefings/sw.js')).text();
    const handlers = {};
    let display, url;
    const worker = {
      addEventListener:(type, cb) => handlers[type] = cb,
      registration:{showNotification:(title, options) => display = options},
      clients:{openWindow:target => url = target}, location
    };
    new Function('self',source)(worker);
    const id = document.querySelector('article').id;
    handlers.push({data:{json:()=>({id,body:'Preview'})},waitUntil:()=>{}});
    handlers.notificationclick({notification:{close:()=>{},data:display.data},waitUntil:()=>{}});
    return {icon:display.icon,silent:display.silent, body:display.body,url,id};
  });
  expect(result.silent).toBe(true);
  expect(result.icon).toBe('/briefings/newspaper-192.png');
  expect(result.body).toBe('Preview');
  expect(result.url).toBe(page.url() + '#' + result.id);
  await page.goto(result.url);
  await expect(page.locator('#'+result.id)).toBeInViewport();
});

test('Briefs uses its newspaper artwork for installation and alerts', async ({page, request}) => {
  await page.goto('/briefings/');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href','/briefings/newspaper.svg');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href','/briefings/newspaper-180.png');
  const manifest = await (await request.get('/briefings/manifest.webmanifest')).json();
  expect(manifest.icons.map(icon => icon.src)).toEqual(['/briefings/newspaper-192.png','/briefings/newspaper-512.png']);
  for (const size of [180,192,512]) {
    const png = await (await request.get('/briefings/newspaper-' + size + '.png')).body();
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([size,size]);
  }
});

test('the Dock badge counts distinct editions across worker restarts and clears on open', async ({page}) => {
  await page.goto('/briefings/');
  const counts = await page.evaluate(async () => {
    const source = await (await fetch('/briefings/sw.js')).text();
    const counts: number[] = [];
    const worker = () => {
      const handlers = {};
      const scope = {
        addEventListener:(type, cb) => handlers[type] = cb,
        registration:{showNotification:async()=>{}},
        navigator:{setAppBadge:async n=>counts.push(n),clearAppBadge:async()=>counts.push(0)},
        caches, location
      };
      new Function('self',source)(scope);
      return handlers;
    };
    const push = async id => {
      let pending;
      worker().push({data:{json:()=>({id,body:'Preview'})},waitUntil:p=>pending=p});
      await pending;
    };
    await push('b-202612161015');
    await push('b-202612161015');
    await push('b-202612171015');
    let pending;
    worker().message({data:'briefs-open',waitUntil:p=>pending=p});
    await pending;
    await push('b-202612181015');
    return counts;
  });
  expect(counts).toEqual([1,1,2,0,1]);
});

test('the installed app signals a visible open', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'standalone',{value:true});
    Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve({
      active:{postMessage:msg=>document.body.dataset.signal=msg}
    })}});
  });
  await page.goto('/briefings/');
  await expect(page.locator('body')).toHaveAttribute('data-signal','briefs-open',{timeout:1500});
});
