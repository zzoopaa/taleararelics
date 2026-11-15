// Run after `bundle exec jekyll build`: node scripts/check-site.cjs [_site] [baseurl]
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || '_site');
const base = process.argv[3] ?? '/taleara-relics';
function walk(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(e => e.isDirectory() ? walk(path.join(dir,e.name)) : [path.join(dir,e.name)]);
}
const files = new Set(walk(root).map(f => path.relative(root,f).split(path.sep).join('/')));
const pages = [...files].filter(f => f.endsWith('.html'));
const errors = [];
const idsByPage = new Map();
let references = 0;
const voidTags = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
for (const file of pages) {
  const html = fs.readFileSync(path.join(root,file),'utf8').replace(/<!--[\s\S]*?-->/g,'');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  idsByPage.set(file,new Set(ids));
  if (ids.length !== new Set(ids).size) errors.push(`${file}: duplicate IDs`);
  if (/\{[{%]|\]\([^\n]+\)/.test(html)) errors.push(`${file}: unrendered Liquid or Markdown`);
  const stack = [];
  for (const match of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag=match[2].toLowerCase();
    if (voidTags.has(tag)) continue;
    if (match[1]) {
      const open=stack.pop();
      if (open !== tag) errors.push(`${file}: closing ${tag}, expected ${open}`);
    } else stack.push(tag);
  }
  if(stack.length) errors.push(`${file}: unclosed ${stack.join(', ')}`);
}
for (const file of pages) {
  const html=fs.readFileSync(path.join(root,file),'utf8').replace(/<!--[\s\S]*?-->/g,'');
  for (const m of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    const raw=m[1].replaceAll('&amp;','&');
    if (!raw) {errors.push(`${file}: empty URL`); continue;}
    const url=new URL(raw, `https://audit.invalid${base}/${file}`);
    if(url.origin !== 'https://audit.invalid') continue;
    references++;
    if(base && !url.pathname.startsWith(`${base}/`)) {errors.push(`${file}: URL misses baseurl: ${raw}`); continue;}
    let target=decodeURIComponent(url.pathname.slice(base.length)).replace(/^\//,'');
    if(!target || target.endsWith('/')) target+='index.html';
    if(!files.has(target) && files.has(`${target}/index.html`)) target+='/index.html';
    if(!files.has(target)) errors.push(`${file}: missing ${raw}`);
    else if(url.hash && idsByPage.has(target) && !idsByPage.get(target).has(decodeURIComponent(url.hash.slice(1)))) errors.push(`${file}: missing fragment ${raw}`);
  }
}
for(const folder of ['relics','halloween']) {
  for(const name of fs.readdirSync(folder).filter(n=>n.endsWith('.md') && n !== 'relic.md')) {
    const text=fs.readFileSync(`${folder}/${name}`,'utf8').split(/^---\s*$/m)[1];
    const labels=[...text.matchAll(/label: (.+)/g)].map(m=>m[1].trim());
    if(labels.length !== new Set(labels).size) errors.push(`${folder}/${name}: duplicate info labels`);
    for(const label of ['Particle Effects','Sound Effects']) {
      const value=text.match(new RegExp(`label: ${label}\\s+value: ['"]?([^'"\\r\\n]+)`))?.[1];
      if(value && !['Yes','None'].includes(value)) errors.push(`${folder}/${name}: invalid ${label}: ${value}`);
    }
  }
}
console.log(`Checked ${pages.length} pages and ${references} local links/assets.`);
if(errors.length) {console.error(errors.join('\n')); process.exitCode=1;} else console.log('All checks passed.');
