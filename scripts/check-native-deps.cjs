// Guard against committing a lockfile that omits another platform's native packages.
const fs = require('node:fs');
const path = require('node:path');
const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package-lock.json'), 'utf8'));
const families = [
  ['node_modules/rolldown', '@rolldown/binding-linux-ARCH-gnu'],
  ['node_modules/@tailwindcss/oxide', '@tailwindcss/oxide-linux-ARCH-gnu'],
  ['node_modules/lightningcss', 'lightningcss-linux-ARCH-gnu'],
  ['node_modules/sharp', '@img/sharp-linux-ARCH'],
  ['node_modules/tsx/node_modules/esbuild', '@esbuild/linux-ARCH'],
];
function resolveRecord(owner, name) {
  let prefix = owner;
  while (prefix.includes('node_modules/')) {
    prefix = prefix.slice(0, prefix.lastIndexOf('node_modules/'));
    const found = lock.packages[prefix + 'node_modules/' + name];
    if (found) return found;
    prefix = prefix.replace(/\/$/, '');
  }
  return lock.packages['node_modules/' + name];
}
const failures = [];
for (const [owner, template] of families) {
  for (const architecture of ['x64', 'arm64']) {
    const name = template.replace('ARCH', architecture);
    const expected = lock.packages[owner]?.optionalDependencies?.[name];
    const actual = resolveRecord(owner, name);
    if (!expected || !actual || actual.version !== expected || !actual.integrity)
      failures.push(name);
  }
}
if (failures.length) {
  console.error('Lockfile is missing pinned Linux native dependencies: ' + failures.join(', '));
  process.exit(1);
}
console.log('Lockfile includes pinned Linux x64/arm64 native dependencies for the build and runtime.');
