import fs from 'fs';

const files = [
  '.env.example',
  'lib/db.ts',
  'lib/env-check.ts',
  'lib/logger.ts',
  'lib/backup.ts',
  'scripts/backup-db.ts',
  'app/api/health/route.ts',
  'app/admin/(dashboard)/settings/page.tsx',
  'app/layout.tsx',
  'lib/settings.ts',
  'next.config.ts'
];

for (const f of files) {
  try {
    const content = fs.readFileSync(f, 'utf8');
    console.log('=== ' + f + ' ===');
    console.log(content.substring(0, 600).replace(/\n/g, ' | '));
    console.log('...');
  } catch (e) {
    console.log(f + ': ERROR - ' + e.message);
  }
  console.log('');
}
