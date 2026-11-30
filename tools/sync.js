const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'server');
const dstDir = path.join(root, 'cloudfunctions', 'browse', 'vendor');

fs.rmSync(dstDir, { recursive: true, force: true });
fs.mkdirSync(path.join(dstDir, 'lib'), { recursive: true });

let bytes = 0;
let count = 0;
for (const name of ['engine.js']) {
  const buf = fs.readFileSync(path.join(srcDir, name));
  fs.writeFileSync(path.join(dstDir, name), buf);
  bytes += buf.length; count++;
}
for (const f of fs.readdirSync(path.join(srcDir, 'lib'))) {
  if (!f.endsWith('.js')) continue;
  const buf = fs.readFileSync(path.join(srcDir, 'lib', f));
  fs.writeFileSync(path.join(dstDir, 'lib', f), buf);
  bytes += buf.length; count++;
}
fs.writeFileSync(path.join(dstDir, 'VERSION'), new Date().toISOString() + '\n');
console.log('synced', count, 'files,', (bytes / 1024).toFixed(1), 'KB ->', dstDir);