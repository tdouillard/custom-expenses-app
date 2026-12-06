import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.js';

/* Copies what GitHub Pages must serve itself (no CDN) into vendor/ and auth/:
   - the minified Alpine.js build,
   - Pebble from the shared style package (the `shared-style-lib` dependency): its CSS and the plain-JS dropdown,
   - the Hub kit (the `hub` dependency, kit/ folder: sign-in, session, access) into vendor/hub-kit/, and its ready-made
     callback page into auth/callback.html (the redirect target of the Hub sign-in).
   After a new release: `npm update shared-style-lib hub && npm run vendor`, then commit vendor/ and auth/.
   Set PEBBLE_DIR to a local checkout's pebble/src folder, or HUB_KIT_DIR to a checkout's kit/ folder, to try changes before they are released. */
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

const HUB_KIT_DIR = process.env.HUB_KIT_DIR || join(ROOT, 'node_modules', 'hub', 'kit');
const HUB_KIT_OUT = join(ROOT, 'vendor', 'hub-kit');
if (!existsSync(join(HUB_KIT_DIR, 'index.js'))) throw new Error(`Hub kit not found at ${HUB_KIT_DIR}. Run npm install, or set HUB_KIT_DIR.`);
rmSync(HUB_KIT_OUT, { recursive: true, force: true });
cpSync(HUB_KIT_DIR, HUB_KIT_OUT, { recursive: true });
mkdirSync(join(ROOT, 'auth'), { recursive: true });
copyFileSync(join(HUB_KIT_DIR, 'callback.html'), join(ROOT, 'auth', 'callback.html'));
console.log(`vendor/hub-kit and auth/callback.html updated from ${HUB_KIT_DIR}`);
