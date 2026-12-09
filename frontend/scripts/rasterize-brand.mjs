// Rasterize PWA icons and the Open Graph image from the generated SVG brand assets.
// Run from frontend/: node scripts/rasterize-brand.mjs
import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';

const types = {'.svg': 'image/svg+xml', '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp'};
const server = createServer(async (req, res) => {
  try {
    const file = 'public' + req.url;
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('content-type', types[extname(file)] || 'text/plain');
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

async function shot(html, width, height, path, scale = 1) {
  const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: scale});
  await page.setContent(html.replaceAll('{base}', base), {waitUntil: 'networkidle'});
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path, omitBackground: true});
  await page.close();
}

const icon = (size) => `<style>html,body{margin:0;background:transparent}</style><img src="{base}/icon.svg" width="${size}" height="${size}">`;
await shot(icon(192), 192, 192, 'public/icons/icon-192.png');
await shot(icon(512), 512, 512, 'public/icons/icon-512.png');
await shot(icon(180), 180, 180, 'public/icons/apple-touch-icon.png');

const og = `<style>
@font-face{font-family:Archivo;src:url({base}/fonts/archivo-latin-wght-normal.woff2) format('woff2-variations');font-weight:100 900;font-stretch:62% 125%}
@font-face{font-family:Plex;src:url({base}/fonts/ibm-plex-mono-latin-500-normal.woff2) format('woff2');font-weight:500}
html,body{margin:0}
.og{width:1200px;height:630px;background:#F4F7F8;position:relative;font-family:Archivo,sans-serif;color:#142B3B;overflow:hidden}
.rule{position:absolute;left:72px;right:72px;top:92px;border-top:2px solid #142B3B}
.meta{position:absolute;left:72px;top:104px;font:500 15px Plex,monospace;letter-spacing:.08em;color:#52616B;text-transform:uppercase}
.logo{position:absolute;right:72px;top:40px;height:40px}
h1{position:absolute;left:72px;top:176px;margin:0;font-size:84px;line-height:.98;letter-spacing:-.03em;font-weight:700;width:900px}
p{position:absolute;left:72px;top:432px;margin:0;font-family:Archivo,sans-serif;font-weight:500;font-size:26px;line-height:1.35;color:#52616B;width:760px}
.benches{position:absolute;right:0;bottom:0;width:420px;height:300px}
.foot{position:absolute;left:72px;bottom:44px;font:500 16px Plex,monospace;letter-spacing:.06em;color:#142B3B}
</style>
<div class="og">
 <img class="logo" src="{base}/brand/shield-lockup-horizontal.svg">
 <div class="rule"></div><div class="meta">Mining-dust field evidence · Joda–Barbil ore belt, Odisha</div>
 <h1>Dust reported on the haul road. Prove what happened next.</h1>
 <p>Offline-first reporting, human review, assigned field work and independent closure for suspected mining-dust events.</p>
 <svg class="benches" viewBox="0 0 420 300" fill="none"><path d="M0 300V190H70V150H140V110H210V70H280V30H350V0H420V300Z" fill="#142B3B"/><path d="M0 190H70V150H140V110H210V70H280V30H350V0" stroke="#6BC4B5" stroke-width="3"/><circle cx="110" cy="80" r="9" fill="#006B64"/></svg>
 <div class="foot">shield-field-evidence.vercel.app</div>
</div>`;
await shot(og, 1200, 630, 'public/og.png');
await browser.close();
server.close();
console.log('Rasterized icons and Open Graph image.');
