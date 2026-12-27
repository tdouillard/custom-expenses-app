import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Writes src/version.js from the version in package.json, so the app can show it: the browser cannot import package.json on this
   static site. Run after changing the version: `npm run version:write`. tests/unit/version.test.js fails while the file is stale. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* The text of src/version.js for a version. */
export function versionJs(version) {
  return `/* Generated from package.json by scripts/write-version.js (npm run version:write). Do not edit. */\nexport const VERSION = '${version}';\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  writeFileSync(join(ROOT, 'src', 'version.js'), versionJs(version));
  console.log(`src/version.js written (${version})`);
}
