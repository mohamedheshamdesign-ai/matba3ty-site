const fs = require('fs');
const c = fs.readFileSync('E:\\matba3ty-site\\docs\\DEPLOYMENT.md', 'utf8');
console.log('String length:', c.length);
console.log('Newline count:', (c.match(/\n/g)||[]).length);
console.log('Contains title:', c.includes('# Production Deployment Guide'));
console.log('First 100 chars:', c.substring(0,100));