// Inspect actual provider Functions inventory, never TOML build settings.
const required = {
  NEXT_PUBLIC_MATBA3TY_PRELAUNCH: value => value === 'true',
  NEXT_PUBLIC_MATBA3TY_STAGING: value => value === 'false',
  MATBA3TY_STAGING_GATE: value => value === 'false',
  SITE_URL: value => value.replace(/\/$/, '') === 'https://www.matba3ty.store',
  PRELAUNCH_PROJECT_REF: value => value === 'hqaifsdftuchvtqsjyzf',
  PRELAUNCH_SERVICE_ROLE_KEY: value => value.length >= 32,
};
const forbidden = ['STAGING_PROJECT_REF', 'STAGING_SERVICE_ROLE_KEY', 'STAGING_PASSWORD',
  'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'MATBA3TY_DEMO', 'OWNER_SETUP_TOKEN'];

/**
 * Checks production configuration only. The existing pinned project is shared
 * with preview: this check cannot certify backend isolation or release readiness.
 * @param {unknown} records Raw site getEnvVars response.
 * @param {unknown} sharedRecords Raw account getEnvVars response.
 */
function validateProductionRuntime(records, sharedRecords = []) {
  const issues = [];
  const issue = (key, code) => issues.push({ key, code });
  const result = () => ({ configured: issues.length === 0, issues,
    isolationVerified: false, releaseReady: false });
  if (!Array.isArray(records) || !Array.isArray(sharedRecords)) {
    issue('inventory', 'invalid-inventory');
    return result();
  }
  const readSource = (source, key) => {
    const entries = source.filter(item => item?.key === key);
    if (!entries.length) return { error: 'missing' };
    if (entries.some(item => !Array.isArray(item.scopes) ||
        item.scopes.some(scope => !['builds', 'functions', 'runtime', 'post_processing'].includes(scope))))
      return { error: 'invalid-inventory' };
    const scoped = entries.filter(item => Array.isArray(item.scopes) && item.scopes.includes('functions'));
    if (!scoped.length) return { error: 'missing-functions-scope' };
    if (scoped.length !== 1 || !Array.isArray(scoped[0].values)) return { error: 'ambiguous' };
    // Do not guess how overlapping branch/production definitions are deployed.
    if (scoped[0].values.some(item => item?.context === 'branch' && item.context_parameter === 'main'))
      return { error: 'ambiguous-context' };
    const candidates = scoped[0].values.filter(item => item?.context === 'production' || item?.context === 'all');
    if (!candidates.length) return { error: 'missing-context-value' };
    if (candidates.length !== 1) return { error: 'ambiguous-context' };
    const metadata = { context: candidates[0].context, scopes: scoped[0].scopes,
      contexts: scoped[0].values.map(item => item?.context) };
    if (typeof candidates[0].value !== 'string' ||
        (scoped[0].is_secret === true && (candidates[0].value.length < 32 || /^\*+$/.test(candidates[0].value))))
      return { ...metadata, error: 'unreadable-value' };
    return { ...metadata, value: candidates[0].value };
  };
  const absent = ['missing', 'missing-functions-scope', 'missing-context-value'];
  const read = key => {
    const selected = readSource(records, key);
    if (!absent.includes(selected.error)) return selected;
    const shared = readSource(sharedRecords, key);
    return shared.error === 'missing' ? selected : shared;
  };
  // A production override must not conceal a shared secret reaching previews or builds.
  const credentialDefinitions = [...records, ...sharedRecords].filter(item => item?.key === 'PRELAUNCH_SERVICE_ROLE_KEY');
  if (credentialDefinitions.some(item => !Array.isArray(item.scopes) || !Array.isArray(item.values)))
    issue('PRELAUNCH_SERVICE_ROLE_KEY', 'invalid-inventory');
  if (credentialDefinitions.some(item => Array.isArray(item.scopes) &&
      (item.scopes.length !== 1 || item.scopes[0] !== 'functions')))
    issue('PRELAUNCH_SERVICE_ROLE_KEY', 'functions-only-required');
  if (credentialDefinitions.some(item => Array.isArray(item.values) &&
      (item.values.length !== 1 || item.values[0]?.context !== 'production')))
    issue('PRELAUNCH_SERVICE_ROLE_KEY', 'production-only-credential');
  for (const [key, accepts] of Object.entries(required)) {
    const selected = read(key);
    if (selected.error) issue(key, selected.error);
    else if (!accepts(selected.value)) issue(key, 'invalid-value');
    if (selected.context && selected.context !== 'production') issue(key, 'production-context-required');
  }
  for (const key of forbidden) {
    const selected = read(key);
    if (selected.value) issue(key, 'forbidden');
    else if (selected.error && !absent.includes(selected.error)) issue(key, selected.error);
  }
  for (const [key, accepts] of [
    ['PAYMOB_VERIFIED', value => value !== 'true'],
    ['PRELAUNCH_REVIEW_ORIGIN', value => value === 'https://prelaunch-review--matba3ty-demo-f1562b86.netlify.app'],
  ]) {
    const selected = read(key);
    if (selected.value !== undefined && !accepts(selected.value)) issue(key, 'invalid-value');
    else if (selected.error && !absent.includes(selected.error)) issue(key, selected.error);
  }
  return result();
}

module.exports = { validateProductionRuntime };
