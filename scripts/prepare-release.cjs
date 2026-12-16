// Assemble reviewed application inputs without loading local environments or data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const name = process.argv[2];
if (process.cwd() !== root || !/^(prelaunch|preview)-[a-z0-9-]+$/.test(name || ''))
  throw Error('Run at the project root with an identified release folder name.');
const target = path.join(root, 'release', name);
if (fs.existsSync(target)) throw Error('Release folder already exists; preserve it and choose a new checkpoint.');
fs.mkdirSync(target, { recursive: true });
const inputs = [];
for (const dir of ['src', 'public', 'supabase/migrations']) {
  for (const relative of fs.readdirSync(path.join(root, dir), { recursive: true })) {
    const source = path.join(root, dir, relative);
    if (!fs.statSync(source).isFile()) continue;
    const file = path.join(dir, relative);
    if (/(^|[\\/])(?:\.env[^\\/]*|\.data|\.git|node_modules)([\\/]|$)/.test(file)) throw Error('Excluded release input');
    const data = fs.readFileSync(source);
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, data);
    inputs.push({ path: file.replaceAll('\\', '/'), sha256: crypto.createHash('sha256').update(data).digest('hex') });
  }
}
for (const file of ['package.json', 'package-lock.json', 'next.config.ts', 'next-env.d.ts', 'tsconfig.json', 'postcss.config.mjs', 'redirects.json']) {
  const data = fs.readFileSync(path.join(root, file));
  fs.writeFileSync(path.join(target, file), data);
  inputs.push({ path: file, sha256: crypto.createHash('sha256').update(data).digest('hex') });
}
if (name.startsWith('preview-')) {
  fs.mkdirSync(path.join(target, 'netlify/edge-functions'), { recursive: true });
  for (const [file, destination] of [['scripts/staging-netlify.toml', 'netlify.toml'], ['netlify/edge-functions/preview.js', 'netlify/edge-functions/preview.js']]) {
    const data = fs.readFileSync(path.join(root, file));
    fs.writeFileSync(path.join(target, destination), data);
    inputs.push({ path: file, sha256: crypto.createHash('sha256').update(data).digest('hex') });
  }
} else fs.writeFileSync(path.join(target, 'netlify.toml'), '[build]\n  command = "npm run build"\n  publish = ".next"\n\n[[headers]]\n  for = "/*"\n  [headers.values]\n    X-Robots-Tag = "noindex, nofollow, noarchive, nosnippet"\n');
fs.writeFileSync(path.join(target, 'source-manifest.json'), JSON.stringify({ preparedAt: new Date().toISOString(), inputs }, null, 2));
console.log(JSON.stringify({ directory: target, inputs: inputs.length, environmentFiles: 0, dataDirectories: 0 }));
