/* Light / dark theme (Pebble reads data-theme on <html>). The choice is remembered on the device. */
const KEY = 'expenses.theme';

export function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { saved = null; }
  const system = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : system;
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(KEY, next); } catch { /* storage blocked: keeps the choice for this visit only */ }
  return next;
}
