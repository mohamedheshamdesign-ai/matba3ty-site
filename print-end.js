const fs = require('fs');
const c = fs.readFileSync('E:\\matba3ty-site\\docs\\SECURITY-REVIEW.md', 'utf8');
const lines = c.split('\n');
console.log('Total lines:', lines.length);
for (let i = Math.max(0, lines.length - 25); i < lines.length; i++) {
  console.log((i + 1) + ': ' + lines[i].substring(0, 100));
}
