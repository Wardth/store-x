const fs = require('fs');
const path = require('path');

const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
    );

const risky = /from '(react-i18next|sonner|@radix-ui\/[^']+|@\/components\/providers[^']*)'/;

for (const file of walk('src').filter((f) => /\.(ts|tsx)$/.test(f))) {
  const source = fs.readFileSync(file, 'utf8');
  const isClient = /^\s*'use client';/.test(source);
  if (isClient) continue;
  const lines = source.split('\n');
  const hits = lines.filter((line) => risky.test(line) && line.includes('import') && !line.includes('import type'));
  if (hits.length) console.log(file, '->', hits.map((l) => l.trim()).join(' | '));
}
