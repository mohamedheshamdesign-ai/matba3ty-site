const fs = require('fs');
const c = fs.readFileSync('E:\\matba3ty-site\\docs\\DEPLOYMENT.md', 'utf8');
const lines = c.split('\n');
const start = Math.max(0, lines.length - 20);
for (let i = start; i < lines.length; i++) {
  console.log((i + 1) + ': ' + lines[i]);
}