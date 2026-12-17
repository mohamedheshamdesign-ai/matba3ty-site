// Read-only operator check. Capture provider output privately; emit no values.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validateProductionRuntime } = require('./netlify-runtime-policy.cjs');
const root = path.resolve(__dirname, '..');
const siteId = 'd06f35ca-fbd6-483e-adbf-0ab8d107fe96';
const cli = [path.join(root, 'node_modules/netlify-cli/bin/run.js'),
  path.join(root, '.data/staging-tools/node_modules/netlify-cli/bin/run.js')].find(file => fs.existsSync(file));
function api(operation, data) {
  if (!cli) throw Error('CLI unavailable');
  const reply = spawnSync(process.execPath, [cli, 'api', operation, '--data', JSON.stringify(data)], {
    cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 10000000,
    env: { ...process.env, NETLIFY_CLI_TELEMETRY_DISABLED: '1' },
  });
  if (reply.status !== 0) throw Error('Provider read unavailable');
  return JSON.parse(reply.stdout);
}
try {
  const site = api('getSite', { site_id: siteId });
  if (site.id !== siteId || site.name !== 'matba3ty-demo-f1562b86' ||
      site.build_settings?.repo_url !== 'https://github.com/mohamedheshamdesign-ai/matba3ty-site' ||
      site.build_settings?.repo_branch !== 'main') throw Error('Unexpected target');
  const accountId = site.account_slug || site.account_id;
  const inventory = api('getEnvVars', { account_id: accountId, site_id: siteId });
  const shared = api('getEnvVars', { account_id: accountId });
  const result = validateProductionRuntime(inventory, shared);
  console.log(JSON.stringify({ siteId, ...result }, null, 2));
  process.exitCode = result.configured ? 0 : 1;
} catch {
  console.error('Runtime configuration check unavailable; no provider error or secret values emitted.');
  process.exitCode = 2;
}
