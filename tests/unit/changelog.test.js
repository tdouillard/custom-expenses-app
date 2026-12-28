// The changelog and its translations (CHANGELOG.<lang>.md): the same versions, dates, sections and item counts as CHANGELOG.md, read
// with the kit's parser (the CI check reads them the same way); the languages are those index.html lists in langs; and the static
// server publishes each file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseChangelog, translatedSections } from '../../vendor/hub-kit/changelog.js';
import { createStaticServer } from '../../scripts/static-server.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const TRANSLATION = /^CHANGELOG\.([a-z]{2})\.md$/;
const languages = readdirSync(ROOT).map((name) => TRANSLATION.exec(name)?.[1]).filter(Boolean).sort();
const versionsOf = (file) => parseChangelog(read(file)).filter((entry) => entry.version);
const english = versionsOf('CHANGELOG.md');

/* The shape of a version as the reader sees it: each "### ... Changes" list with its number of "- " items. */
const shapeOf = (entry) => entry.body.split(/^### /m).slice(1).map((part) => {
  const [heading, ...lines] = part.split('\n');
  return `${heading.trim()}: ${lines.filter((line) => /^- \S/.test(line)).length} item(s)`;
});

test('there is a CHANGELOG.<lang>.md for each language that index.html lists in langs, and no other', () => {
  const html = read('index.html');
  const listed = /<hub-changelog\b[^>]*\slangs="([^"]*)"/.exec(html)?.[1];
  assert.ok(listed, 'index.html has a <hub-changelog> with langs');
  assert.deepEqual(languages, listed.split(/\s+/).filter(Boolean).sort());
  assert.ok(languages.length > 0);
});

for (const lang of languages) {
  const file = `CHANGELOG.${lang}.md`;

  test(`${file} has the versions, dates, sections and item counts of CHANGELOG.md`, () => {
    const translated = versionsOf(file);
    assert.deepEqual(translated.map((entry) => entry.heading), english.map((entry) => entry.heading));
    assert.equal(parseChangelog(read(file)).every((entry) => entry.version), true, 'every "## x.y.z - YYYY-MM-DD" heading is valid');
    english.forEach((entry, i) => {
      assert.deepEqual(shapeOf(translated[i]), shapeOf(entry), `${entry.version}`);
    });
  });

  test(`${file}: each section of the English changelog gets its translated items in the panel`, () => {
    english.forEach((entry, i) => {
      const sections = translatedSections(entry, versionsOf(file)[i]);
      assert.deepEqual(sections.map((section) => section.translated), sections.map(() => true), entry.version);
    });
  });

  test(`${file} is published by the static server as it is`, async () => {
    const server = createStaticServer(ROOT);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address();
      const response = await fetch(`http://127.0.0.1:${port}/${file}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^text\/markdown/);
      assert.equal(await response.text(), read(file));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
