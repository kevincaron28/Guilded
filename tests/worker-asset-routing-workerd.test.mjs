// Which requests run the website Worker (docs/WORKER_QUOTA.md). Cloudflare's own asset router (Miniflare, offline, no
// deploy) reads the real wrangler.jsonc and the built dist/site; a stub Worker answers "worker" to whatever reaches it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rootAssets } from '../scripts/root-assets.mjs';

const require = createRequire(new URL('../node_modules/wrangler/package.json', import.meta.url));
const { Miniflare } = require('miniflare');
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
const root = fileURLToPath(new URL('..', import.meta.url));

const files = (directory) => readdirSync(directory, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? files(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]);
// Every file the built pages load, as the address a browser would ask for.
function loaded(html, page) {
  const list = [];
  for (const [tag, element] of html.matchAll(/<(link|script|img|source|video)\b[^>]*>/gi)) {
    if (element === 'link' && /\brel="(?:canonical|alternate)"/.test(tag)) continue;
    for (const [, name, value] of tag.matchAll(/\s(href|src|srcset|poster)="([^"]*)"/g)) {
      for (const one of name === 'srcset' ? value.split(',').map(part => part.trim().split(/\s+/)[0]) : [value]) {
        if (!one || /^(?:[a-z]+:|\/\/)/i.test(one)) continue;
        list.push({ page, value: one });
      }
    }
  }
  return list;
}
const pages = files('dist/site').filter(file => file.endsWith('.html'));
const references = pages.flatMap(file => loaded(readFileSync(file, 'utf8'), file.slice('dist/site'.length)));

let runtime;
beforeAll(async () => {
  runtime = new Miniflare({ cf: false, logRequests: false, workers: [{ config: {
    name: 'asset-routing', compatibilityDate: config.compatibility_date,
    manifest: { mainModule: 'stub.mjs', modulesRoot: root, modules: { 'stub.mjs': { type: 'esm', contents: "export default { fetch() { return new Response('worker', { headers: { 'x-ran': 'worker' } }); } };" } } },
    assets: { directory: resolve('dist/site'), hasUserWorker: true, htmlHandling: config.assets.html_handling, notFoundHandling: config.assets.not_found_handling, runWorkerFirst: config.assets.run_worker_first }
  } }] });
  await runtime.ready;
}, 60_000);
afterAll(async () => { await runtime?.dispose(); }, 30_000);

const ask = (path) => runtime.dispatchFetch(`https://guildedwow.com${path}`, { redirect: 'manual' });
const ranWorker = async (path) => {
  const response = await ask(path);
  await response.arrayBuffer();
  return response.headers.get('x-ran') === 'worker';
};

describe('requests that must not spend the daily Worker quota', () => {
  it('answers ads files, the consent script, the release feed and site files from static assets', async () => {
    for (const path of ['/ads.txt', '/app-ads.txt', '/consent.js', '/releases.json', '/style.css', '/design-tokens.css', '/atelier.css', '/site.js', '/language.js', '/nav.mjs', '/favicon.png', '/logo-88.webp', '/creator/style.css', '/creator/nav.js', '/creator/assets/emblem.webp', '/docs/images/owner-setup/discord-start.jpg', '/download/', '/community/']) {
      expect(await ranWorker(path), path).toBe(false);
    }
  });
  it('serves ads.txt with the AdSense line, its type, cache time and the security headers', async () => {
    const response = await ask('/ads.txt');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('google.com, pub-6948243189424271, DIRECT, f08c47fec0942fa0\n');
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
  });
  it('gives static answers the _headers security headers', async () => {
    for (const path of ['/style.css', '/download/', '/consent.js']) {
      const response = await ask(path);
      await response.arrayBuffer();
      expect(response.headers.get('x-frame-options'), path).toBe('DENY');
      expect(response.headers.get('x-content-type-options'), path).toBe('nosniff');
      expect(response.headers.get('strict-transport-security'), path).toBe('max-age=31536000; includeSubDomains');
      expect(response.headers.get('content-security-policy'), path).toContain("default-src 'self'");
      expect(response.headers.get('referrer-policy'), path).toBe('strict-origin-when-cross-origin');
    }
  });
});

describe('requests the Worker still answers (redirects, French, ads, the bot)', () => {
  it('runs the Worker for pages, redirects, the API and bot pages', async () => {
    for (const path of ['/', '/?lang=fr', '/fr/', '/fr/guide/start/', '/guide/', '/guide/install/', '/docs/PRIVACY', '/reference/', '/robots.txt', '/sitemap.xml',
      '/googlefc463a9e1454c920.html', '/features/', '/start', '/privacy', '/help', '/editions/', '/retail/', '/companion/old', '/owner', '/support', '/creator/', '/index.html',
      '/api/v1/standings', '/api/v1/hub', '/health', '/g/quebec-gold/', '/leaderboards/', '/forever/leaderboards/', '/players/x', '/recruitment/', '/me/', '/auth/login',
      '/leaderboards/summary.json', '/leaderboards/run/r1/card.png', '/news/headlines.json', '/downloads/Guilded.Companion.Setup.exe', '/app/ranks', '/.well-known/does-not-exist', '/no-such-page']) {
      expect(await ranWorker(path), path).toBe(true);
    }
  });
});

describe('what built pages load', () => {
  it('uses root addresses only, so a /fr/ page asks for the same files as the English one', () => {
    expect(references.length).toBeGreaterThan(100);
    expect(references.filter(reference => !reference.value.startsWith('/') && !reference.value.startsWith('#'))).toEqual([]);
  });
  it('loads no static file through the Worker', async () => {
    const paths = [...new Set(references.map(reference => reference.value.split(/[?#]/)[0]))]
      .filter(path => existsSync(`dist/site${decodeURIComponent(path)}`));
    expect(paths.length).toBeGreaterThan(30);
    const through = [];
    for (const path of paths) if (await ranWorker(path)) through.push(path);
    expect(through).toEqual([]);
  }, 60_000);
  it('rewrites only files, never page links, canonical or alternate addresses', () => {
    const html = '<link rel="canonical" href="x/"><link rel="stylesheet" href="../style.css"><img src="images/a.webp" srcset="images/a.webp 800w, ../b.webp 1200w"><a href="../index.html">h</a><a href="../downloads/a.zip">z</a><a href="#fr">f</a><script src="https://example.com/x.js"></script><img src="data:image/png;base64,AA==">';
    expect(rootAssets(html, '/guide/index.html')).toBe('<link rel="canonical" href="x/"><link rel="stylesheet" href="/style.css"><img src="/guide/images/a.webp" srcset="/guide/images/a.webp 800w, /b.webp 1200w"><a href="../index.html">h</a><a href="/downloads/a.zip">z</a><a href="#fr">f</a><script src="https://example.com/x.js"></script><img src="data:image/png;base64,AA==">');
  });
});
