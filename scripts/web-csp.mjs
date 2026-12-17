// Run node scripts/web-csp.mjs --write after reviewing changes to inline scripts.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function scriptHashes(html) {
  const blocks = html.replace(/\r\n?/g, '\n').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi);
  return Array.from(blocks, ([, attrs, body]) => {
    if (/\bsrc\s*=/i.test(attrs) || !body.trim()) return '';
    return "'sha256-" + createHash('sha256').update(body).digest('base64') + "'";
  }).filter(Boolean);
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--write') {
  // Only these reviewed documents may contribute executable inline code.
  const pages = ['index.html', 'assets/news/2026-07-ceara-electronica/sonic-agenda-tres-festas-lineups.html'];
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const hashes = new Set(pages.flatMap(page => scriptHashes(read(page))));
  const config = read('vercel.json');
  const updated = config.replace(/script-src 'self'(?: 'sha256-[a-zA-Z0-9+/=]+')*(?=[ ;])/, "script-src 'self' " + [...hashes].join(' '));
  if (!hashes.size || !updated.includes("script-src 'self' 'sha256-")) throw Error('Missing script policy');
  if (config !== updated) writeFileSync(new URL('../vercel.json', import.meta.url), updated);
  console.log('CSP script hashes', hashes.size);
}
