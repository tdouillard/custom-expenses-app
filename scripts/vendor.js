import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.js';

/* Copies what GitHub Pages must serve itself (no CDN) into vendor/:
   - the minified Alpine.js build,
   - Pebble from the shared style package (the `shared-style-lib` dependency): its CSS and the plain-JS dropdown.
   After a new shared-style-lib release: `npm update shared-style-lib && npm run vendor`, then commit vendor/.
   Set PEBBLE_DIR to a local checkout's pebble/src folder to try library changes before they are released. */
mkdirSync(join(ROOT, 'vendor'), { recursive: true });
copyFileSync(join(ROOT, 'node_modules', 'alpinejs', 'dist', 'cdn.min.js'), join(ROOT, 'vendor', 'alpine.min.js'));
console.log('vendor/alpine.min.js updated');

const PEBBLE_DIR = process.env.PEBBLE_DIR || join(ROOT, 'node_modules', 'shared-style-lib', 'pebble', 'src');
const PEBBLE_OUT = join(ROOT, 'vendor', 'pebble');
if (!existsSync(join(PEBBLE_DIR, 'css'))) throw new Error(`Pebble not found at ${PEBBLE_DIR}. Run npm install, or set PEBBLE_DIR.`);
mkdirSync(PEBBLE_OUT, { recursive: true });
for (const file of readdirSync(join(PEBBLE_DIR, 'css')).filter((f) => f.endsWith('.css'))) {
  copyFileSync(join(PEBBLE_DIR, 'css', file), join(PEBBLE_OUT, file));
}
copyFileSync(join(PEBBLE_DIR, 'dropdown.js'), join(PEBBLE_OUT, 'dropdown.js'));
console.log(`vendor/pebble updated from ${PEBBLE_DIR} (CSS and dropdown.js)`);
