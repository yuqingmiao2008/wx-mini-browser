const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dst = path.join(root, 'cloudflare', 'src', 'vendor');
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });

let n = 0;
for (const name of ['html.js', 'reader.js', 'abp.js']) {
  const src = fs.readFileSync(path.join(root, 'server', 'lib', name));
  fs.writeFileSync(path.join(dst, name), src);
  n++;
}
console.log('copied', n, 'files ->', path.relative(root, dst));