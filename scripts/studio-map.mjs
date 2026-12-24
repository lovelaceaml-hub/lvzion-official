// Reads the app's own source and writes .studio/map.json for the Studio workbench: every page, the files behind it,
// where each class and each fixed piece of text lives, and the shared style values. It runs with every build, so new
// pages and components appear in Studio by themselves. It holds source facts only, never a record.
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, normalize, relative} from 'node:path';
import {pathToFileURL} from 'node:url';

const CODE = /\.(tsx|jsx|ts|mjs|js)$/;
const walk = dir => existsSync(dir) ? readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]) : [];

/** The address a page file answers. Groups in brackets are not part of an address. */
export const routeOf = file => '/' + dirname(file).split('/').slice(1).filter(part => !/^\(.*\)$/.test(part)).join('/');

export function readStrings(source) {
  const found = new Set();
  const add = text => {
    const plain = text.replace(/&amp;/g, '&').replace(/&rsquo;|&apos;/g, '’').replace(/\s+/g, ' ').trim();
    if (plain.length > 1 && plain.length <= 90 && /^[A-Z0-9][^<>{}=;]*$/.test(plain) && /[a-z]{2}/.test(plain)) found.add(plain);
  };
  for (const m of source.matchAll(/>([^<>{}]+)</g)) add(m[1]);
  for (const m of source.matchAll(/(['"])((?:(?!\1)[^\\\n]){2,90})\1/g)) add(m[2]);
  return found;
}

export function readClasses(source) {
  const found = new Set();
  for (const m of source.matchAll(/className=(?:"([^"]+)"|\{([^}]*(?:\{[^}]*\}[^}]*)*)\})/g)) {
    const text = m[1] ?? [...(m[2] || '').matchAll(/['"`]([^'"`]+)['"`]/g)].map(x => x[1]).join(' ');
    for (const name of text.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) if (/^[a-z][\w-]{1,60}$/i.test(name)) found.add(name);
    for (const s of (m[2] || '').matchAll(/\bstyles\.(\w+)/g)) found.add(s[1]);
  }
  return found;
}

export function readTokens(css) {
  const light = {}, dark = {};
  for (const block of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = block[1].trim(), into = selector === ':root' ? light : /^:root\[data-lvz-scheme=["']?dark["']?\]$/.test(selector) ? dark : null;
    if (into) for (const m of block[2].matchAll(/(--lvz-[\w-]+)\s*:\s*([^;]+);/g)) into[m[1]] ??= m[2].trim();
  }
  return Object.entries(light).map(([name, value]) => ({name, light: value, dark: dark[name] ?? value}));
}

export function buildMap(root = process.cwd()) {
  const at = file => join(root, file);
  const files = ['app', 'components', 'lib'].flatMap(d => walk(at(d))).map(f => relative(root, f)).filter(f => CODE.test(f) && !f.startsWith('app/api/') && !f.endsWith('.d.ts')).sort();
  const known = new Set(files), text = new Map(files.map(f => [f, readFileSync(at(f), 'utf8')]));
  const find = (from, spec) => { const base = normalize(join(dirname(from), spec)); return ['', '.tsx', '.ts', '.jsx', '.mjs', '.js', '/index.tsx', '/index.ts'].map(x => base + x).find(x => known.has(x)); };
  const imports = new Map(files.map(f => [f, [...new Set([...text.get(f).matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)].map(m => find(f, m[1])).filter(Boolean))]]));
  const reach = start => { const seen = new Set([start]), todo = [start]; while (todo.length) for (const next of imports.get(todo.pop()) || []) if (!seen.has(next)) { seen.add(next); todo.push(next); } return seen; };
  const isView = f => /\.(tsx|jsx)$/.test(f);
  const pages = files.filter(f => /^app\/(?:.*\/)?page\.(tsx|jsx)$/.test(f)).map(file => ({route: routeOf(file), file, uses: [...reach(file)].filter(f => f !== file && isView(f))}));
  // The frame around every page: whatever the root layout uses is on all of them.
  const everywhere = new Set(files.filter(f => /^app\/layout\.(tsx|jsx)$/.test(f)).flatMap(f => [...reach(f)]));
  const views = files.filter(isView), number = new Map(views.map((f, i) => [f, i]));
  const components = views.map(file => ({file, name: file.replace(/^.*\//, '').replace(/\.\w+$/, ''), exports: [...text.get(file).matchAll(/export (?:default )?(?:async )?(?:function|const)\s+([A-Z]\w*)/g)].map(m => m[1]),
    pages: pages.filter(p => p.file === file || p.uses.includes(file)).map(p => p.route), ...(everywhere.has(file) ? {everywhere: true} : {})}));
  const classes = {}, strings = {};
  for (const file of views) {
    for (const name of readClasses(text.get(file))) (classes[name] ||= []).push(number.get(file));
    for (const s of readStrings(text.get(file))) (strings[s] ||= []).push(number.get(file));
  }
  const rules = {};
  for (const file of ['app', 'components', 'styles'].flatMap(d => walk(at(d))).filter(f => f.endsWith('.css')).map(f => relative(root, f)))
    for (const m of readFileSync(at(file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-z][\w-]*)/gi)) if (classes[m[1]] && !rules[m[1]]?.includes(file)) (rules[m[1]] ||= []).push(file);
  return {v: 1, pages: pages.map(({route, file, uses}) => ({route, file, uses: uses.map(f => number.get(f))})), components, classes, rules, strings,
    tokens: readTokens(readFileSync(at('styles/lvz-tokens.css'), 'utf8'))};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const map = {...buildMap(), commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7), at: new Date().toISOString()};
  mkdirSync('.studio', {recursive: true});
  writeFileSync('.studio/map.json', JSON.stringify(map));
  console.log(`Studio map: ${map.pages.length} pages, ${map.components.length} components, ${Object.keys(map.classes).length} classes, ${map.tokens.length} shared values`);
}
