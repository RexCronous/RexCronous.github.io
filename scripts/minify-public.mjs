// Minify the hand-authored assets that Astro copies through public/ untouched.
//
// Everything in public/ is served exactly as written, so cronous.js (105 KB),
// portrait-plate.js (52 KB), chronometer.js and the CSS all shipped with 14–28%
// whitespace. Astro's bundler never sees them. esbuild is already a transitive
// dependency, so this costs nothing new.
//
// Runs against dist/ only — the source files stay readable.
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { transform } from 'esbuild';

const ROOT = new URL('../dist/', import.meta.url).pathname;
const TARGETS = ['.js', '.css'];

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (TARGETS.includes(extname(entry.name))) out.push(path);
  }
  return out;
}

let before = 0;
let after = 0;
let count = 0;

for (const file of await walk(join(ROOT, 'assets'))) {
  const source = await readFile(file, 'utf8');
  const isCss = extname(file) === '.css';

  // A sourcemap comment pointing at a file we are not emitting breaks DevTools.
  const { code } = await transform(source, {
    loader: isCss ? 'css' : 'js',
    minify: true,
    legalComments: 'none',
    sourcemap: false,
  });

  const was = (await stat(file)).size;
  await writeFile(file, code);
  before += was;
  after += Buffer.byteLength(code);
  count += 1;

  process.stdout.write(
    `${((was - Buffer.byteLength(code)) / 1024).toFixed(1).padStart(7)} KB saved  ${file.slice(ROOT.length)}\n`
  );
}

process.stdout.write(
  `\n${count} files · ${(before / 1024).toFixed(1)} KB → ${(after / 1024).toFixed(1)} KB ` +
    `(${(100 - (after / before) * 100).toFixed(1)}% smaller)\n`
);
