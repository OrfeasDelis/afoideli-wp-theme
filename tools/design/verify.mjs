// Checks the reduced pack against the full source, including data needed by product interactions.
// Run after npm run design:build. No browser or WordPress installation required.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
const src = 'theme/afoideli/data';
const out = '.work/design-theme/afoideli/data';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const config = read('tools/design/pilots.json');
const manifest = read(`${out}/manifest.json`);
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
function pack(dir, name) {
  const data = fs.readFileSync(`${dir}/${name}.pack`);
  return new Map([...fs.readFileSync(`${dir}/${name}.idx.php`, 'utf8').matchAll(/^'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/gm)].map(([, k, a, n]) => [k.replace(/\\(['\\])/g, '$1'), JSON.parse(zlib.inflateRawSync(data.subarray(+a, +a + +n)))]));
}
const walk = (n, fn) => { fn(n); for (const c of n.childNodes ?? []) walk(c, fn); };
const attr = (n, name) => n.attrs?.find(a => a.name === name)?.value;
const route = href => href.replace(/^%%URL:(.*?)%%/, '$1').split(/[?#]/)[0].replace(/^\/en(?=\/|$)/, '').replace(/\/$/, '') || '/';
const chosen = new Set(Object.values(config.categories).filter(Boolean).map(id => '/collections/' + id));
const redirects = new Map(read(`${out}/redirects.json`).map(r => [route(r.from), route(r.to)]));
function target(href) { let key = route(href); const seen = new Set(); while (redirects.has(key) && !seen.has(key)) { seen.add(key); key = redirects.get(key); } return key; }
for (const [file, info] of Object.entries(manifest.files)) {
  const data = fs.readFileSync(`${out}/${file}`);
  assert.equal(data.length, info.bytes, file);
  assert.equal(hash(data), info.sha256, file);
}
for (const [file, digest] of Object.entries(manifest.catalogue.sourceFiles)) assert.equal(hash(fs.readFileSync(`${src}/${file}`)), digest, `Full source unchanged: ${file}`);
for (const lang of ['el', 'en']) {
  const full = pack(src, `pages-${lang}`), reduced = pack(out, `pages-${lang}`);
  assert.deepEqual(new Set([...reduced.keys()].filter(k => k.startsWith('/collections/'))), chosen);
  assert.equal(manifest.counts[lang], reduced.size);
  const productOwners = new Map();
  for (const [key, page] of full) {
    if (!key.startsWith('/products/')) continue;
    walk(parseFragment(page.main), n => {
      if (n.tagName !== 'nav' || !(attr(n, 'class') ?? '').split(' ').includes('crumb')) return;
      walk(n, child => { const href = attr(child, 'href'); if (href && chosen.has(route(href))) productOwners.set(key, route(href)); });
    });
  }
  assert.deepEqual(new Set([...reduced.keys()].filter(k => k.startsWith('/products/'))), new Set(productOwners.keys()));
  let links = 0, preservedIslands = 0;
  for (const [key, page] of reduced) {
    if (key === '/__frame') { assert.equal(page.main, full.get(key).main); continue; }
    const tree = parseFragment(page.main);
    walk(tree, n => {
      const href = attr(n, 'href');
      if (n.tagName === 'a' && href?.startsWith('%%URL:')) { assert(reduced.has(target(href)), `${lang}${key} -> ${href}`); links++; }
      const name = attr(n, 'data-afd');
      if (name && Object.hasOwn(page.islands, name)) assert(page.islands[name][+attr(n, 'data-afd-i')], `${key}: ${name} binding`);
    });
    if (chosen.has(key) || productOwners.has(key)) for (const [name, props] of Object.entries(full.get(key).islands)) {
      if (['SaveToggle', 'SectionNav'].includes(name)) continue;
      assert.deepEqual(page.islands[name], props, `${key}: preserve ${name}`);
      preservedIslands++;
    }
  }
  for (const [category, id] of Object.entries(config.categories)) {
    const page = reduced.get('/categories/' + category);
    assert(page, `Category kept: ${category}`);
    const collectionItems = (page.islands.SaveToggle ?? []).filter(p => p.item.kind === 'collection').map(p => route(p.item.href));
    assert.deepEqual(collectionItems, id ? ['/collections/' + id] : [], `${category}: one chosen collection`);
  }
  const search = read(`${out}/search-${lang}.json`), cards = read(`${out}/search-cards-${lang}.json`).cards;
  for (const item of search.entries) {
    assert(reduced.has(target(item.href)), `Search result ${item.href}`);
    assert(cards[item.href], `Search card ${item.href}`);
  }
  // The approved supplier band keeps all suppliers, even when their collection pages are not design pilots.
  assert.deepEqual(reduced.get('/').islands.BrandLine, full.get('/').islands.BrandLine);
  console.log(`${lang}: ${chosen.size} collections, ${productOwners.size} products, ${links} links, ${preservedIslands} intact interaction datasets, ${search.entries.length} search entries`);
}
assert.equal(manifest.site.stage, 'review');
assert.notEqual(manifest.version, read(`${src}/manifest.json`).site.commit.slice(0, 8));
console.log('Full source unchanged; manifest, relationships, bilingual navigation, search and product data verified.');
