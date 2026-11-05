const Database = require('better-sqlite3');
const db = new Database('E:\\matba3ty-site\\var\\matba3ty.db');
const tables = db.all("SELECT name FROM sqlite_master WHERE type='table'");
console.log('Tables:', tables.map(t => t.name).join(', '));
db.close();