// The version: package.json, CHANGELOG.md and src/version.js (the one the settings page shows) agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../../src/version.js';
import { versionJs } from '../../scripts/write-version.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const packageVersion = JSON.parse(read('package.json')).version;

test('src/version.js is the version of package.json (run npm run version:write)', () => {
  assert.equal(VERSION, packageVersion);
});

test('src/version.js is the generated file (run npm run version:write)', () => {
  assert.equal(read('src/version.js'), versionJs(packageVersion));
});

test('the version at the top of CHANGELOG.md is the one in package.json', () => {
  const [top] = read('CHANGELOG.md').split(/^## /m).slice(1);
  assert.match(top, new RegExp(`^${packageVersion.replaceAll('.', '\\.')} - \\d{4}-\\d{2}-\\d{2}\\n`));
});
