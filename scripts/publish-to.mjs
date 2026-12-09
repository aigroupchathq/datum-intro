/* npm run publish-to -- ../datum-intro            (add --force to skip the uncommitted-changes check)
   Copies the built home page into a checkout of the live site repository
   (aigroupchathq/datum-intro, main branch).

   Only the files the home page owns are replaced: index.html, overview.html and assets/drive/
   (wholesale). Everything else belongs to the site repository. The subpages, pages.css and pages.js
   are made there by _build/build.py, and site.css, film.js, instrument.js, fonts and icons are shared
   by every page. The copies in public/ here are older snapshots, so copying them over would undo work
   done on the site. They are never copied, with one exception: a file the home page links to that the
   site does not have yet (a new font, say) is added. A linked file that both sides have but that
   differs is reported and left as the site has it.

   Run npm run build and npm run check first. Review and commit in the target repository afterwards. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const OWNED = ['index.html', 'overview.html', 'assets/drive'];
// Linked from the home page but made by the site repository: never copied, even if missing there.
const SITE_MADE = /^(?:[^/]+\.html|pages\.(?:css|js)|sitemap\.xml|robots\.txt|CNAME|\.htaccess)$/;
const SITE = 'https://datumatelier.uk/';

const args = process.argv.slice(2);
const force = args.includes('--force');
const target = args.find((a) => !a.startsWith('--'));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const drive = join(dist, 'assets', 'drive');
const stop = (msg) => { console.log(msg); process.exit(1); };
const walk = (dir, base = dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base) : [relative(base, join(dir, e.name))]));

if (!target) stop('Usage: npm run publish-to -- <path to datum-intro checkout> [--force]');
const to = resolve(target);
if (!existsSync(join(to, '_build', 'build.py')) || !existsSync(join(to, 'CNAME'))) {
  stop(`${to} does not look like the datum-intro site repository.`);
}
for (const p of OWNED) if (!existsSync(join(dist, p))) stop(`dist/${p} is missing. Run npm run build first.`);

// Uncommitted work on the files about to be replaced would be lost without a trace, so stop first.
if (!force) {
  let dirty;
  try {
    dirty = execFileSync('git', ['-C', to, 'status', '--porcelain', '--untracked-files=all', '--', ...OWNED], { encoding: 'utf8' }).trimEnd();
  } catch {
    stop(`Could not read git status in ${to}. If that is intended, run again with --force.`);
  }
  if (dirty.trim()) {
    stop(`${to} has uncommitted changes in the files this replaces:\n${dirty.replace(/^/gm, '  ')}\n` +
      'Commit or discard them first. If they come from an earlier publish-to run, add --force.');
  }
}

// Every same-site file the home page points at: attributes (src, href, srcset, data-*, og:image),
// JSON-LD and script strings, and url() in its styles.
const refs = new Set();
const keep = (u) => {
  u = u.trim().split(/\s/)[0];
  if (u.startsWith(SITE)) u = u.slice(SITE.length - 1);
  if (!u.startsWith('/') || u.startsWith('//')) return;
  let path;
  try { path = decodeURIComponent(u.split(/[?#]/)[0]).replace(/^\/+/, ''); } catch { return; }
  if (path && !path.endsWith('/')) refs.add(path);
};
const scan = (text) => {
  for (const m of text.matchAll(/\s([\w:-]+)="([^"]*)"/g)) (m[1] === 'srcset' ? m[2].split(',') : [m[2]]).forEach(keep);
  for (const m of text.matchAll(/(["'`])(\/[\w./-]+\.[a-z0-9]{2,5})\1/gi)) keep(m[2]);
  for (const m of text.matchAll(/https:\/\/datumatelier\.uk\/[^\s"'`<>)]*/g)) keep(m[0]);
  for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)/g)) keep(m[1]);
};
for (const page of ['index.html', 'overview.html']) scan(readFileSync(join(dist, page), 'utf8'));
for (const f of walk(drive)) if (/\.(css|js)$/.test(f)) scan(readFileSync(join(drive, f), 'utf8'));

// Decide what happens to each linked file before anything is written.
const added = [], differs = [], missing = [];
for (const p of [...refs].sort()) {
  if (p.startsWith('assets/drive/') || SITE_MADE.test(p)) continue;
  const from = join(dist, p), into = join(to, p);
  if (relative(to, into).startsWith('..') || relative(dist, from).startsWith('..')) continue;
  const inDist = existsSync(from) && statSync(from).isFile();
  const onSite = existsSync(into);
  if (onSite && !statSync(into).isFile()) continue;
  if (!onSite && inDist) added.push(p);
  else if (!onSite) missing.push(p);
  else if (inDist && !readFileSync(from).equals(readFileSync(into))) differs.push(p);
}

for (const f of ['index.html', 'overview.html']) cpSync(join(dist, f), join(to, f));
rmSync(join(to, 'assets', 'drive'), { recursive: true, force: true });
cpSync(drive, join(to, 'assets', 'drive'), { recursive: true });
for (const p of added) {
  mkdirSync(dirname(join(to, p)), { recursive: true });
  cpSync(join(dist, p), join(to, p));
}

const list = (xs) => xs.map((x) => `\n    ${x.split('/').join(sep)}`).join('');
console.log(`Published the home page into ${to}
  replaced  index.html, overview.html, assets/drive/ (${walk(drive).length} files)`);
if (added.length) console.log(`  added     linked from the home page, and the site did not have them yet:${list(added)}`);
if (differs.length) console.log(`  kept      linked from the home page, but the site's copy differs from this project's.
            The site's copy was kept; make any change to these in the site repository:${list(differs)}`);
console.log('  untouched the subpages, pages.css, pages.js and everything else');
if (missing.length) console.log(`\nWarning: the home page links to files that neither side has:${list(missing)}`);
console.log(`\nReview with  git -C ${JSON.stringify(to)} status  and commit there.`);
