const { exec } = require('child_process');
exec('cd "E:\\matba3ty-site" && npx tsx --test "tests/lifecycle.test.ts"', (error, stdout, stderr) => {
  if (error) {
    console.error('exec error:', error);
    console.error('stderr:', stderr);
  }
  console.log('stdout:', stdout);
});