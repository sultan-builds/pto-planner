// Draws the app icons and the link preview image. Run after changing the design:
//   npm start            (in one terminal)
//   npm run images       (in another)
const fs = require('node:fs');
const { chromium } = require('@playwright/test');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const svg = fs.readFileSync('images/icon.svg', 'utf8');
  for (const size of [192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${svg}`);
    await page.screenshot({ path: `images/icon-${size}.png` });
  }

  // Link preview: the title next to the real calendar, 1200 x 630.
  const app = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
  });
  await app.clock.setFixedTime(new Date('2027-03-03T12:00:00'));
  await app.goto('http://127.0.0.1:8765/');
  await app.evaluate(() => document.fonts.ready);
  const calendar = (await app.locator('#tl').screenshot()).toString('base64');
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await card.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Literata:wght@400;600&display=block">
    <style>body{margin:0;height:630px;background:#0b4f8a;color:#fff;font-family:Literata,Georgia,serif;overflow:hidden}
    h1{font-size:84px;line-height:1;margin:64px 72px 16px}p{font-size:34px;margin:0 72px 44px}
    div{background:#fff;border-radius:16px;margin:0 72px;padding:24px}img{display:block;width:100%}</style>
    <h1>PTO planner</h1><p>See who is off. Know your balance before you ask.</p>
    <div><img src="data:image/png;base64,${calendar}"></div>`);
  await card.evaluate(() => document.fonts.ready);
  await card.screenshot({ path: 'images/og.png' });
  await browser.close();
})();
