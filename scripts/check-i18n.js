const fs = require('fs');
const path = require('path');

const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
    );

const files = walk('src').filter((file) => /\.(ts|tsx)$/.test(file));
const used = new Set();

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const pattern = /\bt\(\s*'([a-zA-Z0-9_.]+)'/g;
  let match;
  while ((match = pattern.exec(source))) used.add(match[1]);
}

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );

for (const locale of ['id-ID', 'en-US']) {
  const bundle = JSON.parse(fs.readFileSync(path.join('src', 'locales', `${locale}.json`), 'utf8'));
  const available = new Set(flatten(bundle));
  const missing = [...used].filter((key) => !available.has(key)).sort();
  console.log(`${locale}: ${used.size} keys used, ${missing.length} missing`);
  if (missing.length) console.log(missing.join('\n'));
  const locales = new Set(flatten(JSON.parse(fs.readFileSync('src/locales/id-ID.json', 'utf8'))));
  const other = new Set(flatten(JSON.parse(fs.readFileSync('src/locales/en-US.json', 'utf8'))));
  const missingInOther = [...locales].filter((key) => !other.has(key));
  const missingInId = [...other].filter((key) => !locales.has(key));
  console.log(`${locale}: id-only ${missingInOther.length}, en-only ${missingInId.length}`);
  if (missingInOther.length) console.log('id-only:', missingInOther.join(', '));
  if (missingInId.length) console.log('en-only:', missingInId.join(', '));
  break;
}
