// Looks for personal details and secrets in this public repository. Guide: docs/PLATFORM.md, Private details check.
// It prints the file, line and kind only, never the text it found, because the run log is public too.
//
//   node scripts/check-private-details.mjs --base origin/main   lines this branch adds (what a pull request runs)
//   node scripts/check-private-details.mjs --all                every tracked file
//
// Made-up names go in .github/private-check-names.txt. Any other wanted match: end the line with
// "private-check: allow <reason>".
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const NAMES_FILE = '.github/private-check-names.txt';
const SKIP = /(?:^|\/)(?:package-lock\.json|node_modules\/|vendor\/)|\.svg$/;
const RISKY_FILE = /(?:^|\/)\.env(?:\.(?!example$|sample$)[^/]+)?$|\.(?:pem|p12|pfx|key|xlsx?|csv|vcf|dump|sqlite3?|db|bundle)$/i;
const ALLOW = /private-check: allow \S/;

const RULES = [
  {kind: 'email address', find: /[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi, ok: text => {
    const [user, domain] = text.toLowerCase().split('@');
    return /(?:^|\.)(?:invalid|test|example|localhost)$/.test(domain) || /(?:^|\.)example\.(?:com|org|net)$/.test(domain) ||
      /(?:^|\.)lvz\.app$/.test(domain) || domain.endsWith('gserviceaccount.com') || domain === 'b.co' ||
      /no-?reply/.test(user + '@' + domain) || user === 'user' || (user === 'git' && domain === 'github.com');
  }},
  {kind: 'phone number', find: /(?<![\w.-])(?:\+?1[ .-]?)?(?:\(\d{3}\) ?|\d{3}[.-])\d{3}[ .-]\d{4}(?![\w-])|\+1\d{10}(?!\d)|(?<![\w.-])(?:702|725|775)[ .-]?\d{3}[ .-]?\d{4}(?![\w-])/g,
    ok: text => /^1?(?:555\d{7}|\d{3}555\d{4})$/.test(text.replace(/\D/g, ''))},
  {kind: 'Zoom meeting link', find: /zoom\.us\/(?:j|w)\/\d{9,11}(?!\d)/gi, ok: text => /\/(?:12345678|98765432|100000000)\d+$/.test(text)},
  {kind: 'Signal group id', find: /["']?group_?id["']?\s*[:=]\s*["'][A-Za-z0-9+/_-]{42,44}={0,2}["']/gi, ok: text => /["']FAKE/.test(text)},
  {kind: 'secret', find: new RegExp([
    '-----BEGIN [A-Z ]*PRIVATE KEY-----', '\\bAKIA[0-9A-Z]{16}\\b', '\\bgh[pousr]_[A-Za-z0-9]{30,}', '\\bgithub_pat_\\w{30,}',
    '\\bsk-[A-Za-z0-9_-]{24,}', '\\bsb_secret_[\\w-]{16,}', '\\bsbp_[a-z0-9]{30,}', '\\bvc[pk]_\\w{20,}', '\\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{16,}',
    '\\bGOCSPX-[\\w-]{20,}', '\\bxox[abprs]-[\\w-]{10,}', '\\bey' + 'J[\\w-]{10,}\\.ey' + 'J[\\w-]{20,}\\.[\\w-]{20,}',
  ].join('|'), 'g')},
  {kind: 'database address with a password', find: /postgres(?:ql)?:\/\/[^\s:@/]+:([^\s@/]+)@([^\s/:"'`]+)/gi,
    ok: text => /@(?:localhost|127\.0\.0\.1|[\w.-]*\.(?:example|invalid|test))$/i.test(text) || /:(?:\$|\[|<|\*)/.test(text.slice(11))},
];
const TITLED = /\b(?:[BSDMEPH]\. ?|(?:Brother|Sister|Deacon|Deaconess|Elder|Missionary|Pastor) )([A-Z][a-z]+)\b/g;

/** @param {string} line @param {Set<string>} names @returns {string[]} */
export function kinds(line, names = new Set()) {
  if (ALLOW.test(line)) return [];
  const found = RULES.filter(rule => [...line.matchAll(rule.find)].some(([text]) => !rule.ok?.(text))).map(rule => rule.kind);
  if ([...line.matchAll(TITLED)].some(match => !names.has(match[1].toLowerCase()))) found.push('member name');
  return found;
}

/** @param {string} text */
export const readNames = text => new Set(text.split('\n').map(line => line.replace(/#.*/, '').trim().toLowerCase()).filter(Boolean));

/** Added lines of a zero-context diff. @param {string} diff */
export function addedLines(diff) {
  const lines = [];
  let file = null, number = 0, inHunk = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {file = null; inHunk = false;}
    else if (!inHunk && line.startsWith('+++ ')) file = line === '+++ /dev/null' ? null : line.slice(6).replace(/\t$/, '');
    else if (line.startsWith('@@ ')) {number = Number(/\+(\d+)/.exec(line)?.[1]); inHunk = true;}
    else if (inHunk && line.startsWith('+') && file) lines.push({file, number: number++, text: line.slice(1)});
  }
  return lines;
}

export function scan(args, cwd = process.cwd()) {
  const git = (...argv) => execFileSync('git', ['-c', 'core.quotepath=off', ...argv], {cwd, encoding: 'utf8', maxBuffer: 1 << 29});
  const names = existsSync(join(cwd, NAMES_FILE)) ? readNames(readFileSync(join(cwd, NAMES_FILE), 'utf8')) : new Set();
  let files, lines;
  if (args.length === 1 && args[0] === '--all') {
    files = git('ls-files', '-z').split('\0').filter(Boolean);
    lines = files.filter(file => !SKIP.test(file) && existsSync(join(cwd, file))).flatMap(file => {
      const text = readFileSync(join(cwd, file));
      return text.subarray(0, 8000).includes(0) ? [] : text.toString('utf8').split('\n').map((value, i) => ({file, number: i + 1, text: value}));
    });
  } else if (args.length === 2 && args[0] === '--base') {
    const range = args[1] + '...HEAD';
    files = git('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', range).split('\0').filter(Boolean);
    lines = addedLines(git('diff', '--unified=0', '--no-renames', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', range));
  } else throw new Error('Use --base <branch or commit>, or --all.');
  return [
    ...files.filter(file => RISKY_FILE.test(file)).map(file => ({file, number: 1, kind: 'file type that often holds private data'})),
    ...lines.filter(line => !SKIP.test(line.file) && line.file !== NAMES_FILE)
      .flatMap(line => kinds(line.text, names).map(kind => ({file: line.file, number: line.number, kind}))),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const found = scan(process.argv.slice(2));
    for (const {file, number, kind} of found) {
      console.log(process.env.GITHUB_ACTIONS ? `::error file=${file},line=${number}::Possible ${kind}` : `${file}:${number} possible ${kind}`);
    }
    console.log(found.length ? `${found.length} possible private details. Remove them, or see docs/PLATFORM.md (Private details check) if they are made up.` : 'No private details found by these patterns.');
    if (found.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
