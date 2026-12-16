// Read the local registry and activate skills without invoking a model.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
async function main() {
const root = path.resolve(__dirname, '../..');
const cli = process.env.MATBA3TY_OPENCODE_CLI;
if (!cli || process.cwd() !== root) throw Error('Run at the project root with MATBA3TY_OPENCODE_CLI set.');
const scope = `location%5Bdirectory%5D=${encodeURIComponent(root)}`;
function api(method, route, body) {
  const output = execFileSync(cli, ['api', method, route, ...(body ? ['--data', JSON.stringify(body)] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
  return output.trim() ? JSON.parse(output) : null;
}
const registry = api('get', `/api/skill?${scope}`);
if (registry.location.directory !== root) throw Error('Wrong registry location');
const useful = new Set(['opencode', 'skill-creator', 'frontend-design', 'web-design-guidelines', 'vercel-react-best-practices', 'vercel-composition-patterns', 'vercel-optimize', 'writing-guidelines', 'accessibility-review', 'code-review', 'user-research', 'research-synthesis', 'design-system', 'design-critique', 'webapp-testing', 'pdf', 'docx', 'performance', 'core-web-vitals', ...registry.data.filter(s => s.id.startsWith('mb-')).map(s => s.id)]);
const inventory = registry.data.map(skill => ({
  id: skill.id, path: skill.path, description: skill.description || '',
  sha256: crypto.createHash('sha256').update(skill.content || '').digest('hex'),
  bodyLength: (skill.content || '').length,
  source: skill.path.startsWith(root) ? 'project' : 'global',
  verification: 'registered; activation not checked',
}));
fs.mkdirSync(path.join(root, 'docs/development'), { recursive: true });
fs.mkdirSync(path.join(root, '.data/capability-audit'), { recursive: true });
const selected = inventory.filter(s => useful.has(s.id));
const missing = [...useful].filter(id => !inventory.some(skill => skill.id === id));
if (missing.length) throw Error('Required skill registration missing');
const sessions = [];
for (const agent of ['matba3ty', 'mb-qa', 'mb-frontend']) {
  const session = api('post', '/api/session', { title: `Matba3ty ${agent} skill activation audit`, agent, location: { directory: root } }).data;
  sessions.push({ agent, id: session.id });
  for (const skill of selected) {
    try {
      api('post', `/api/experimental/session/${session.id}/skill`, { id: skill.id, resume: false });
      skill.activations = [...(skill.activations || []), agent];
    } catch {
      skill.failures = [...(skill.failures || []), agent];
    }
  }
}
for (const item of selected) item.verification = item.failures?.length ? 'activation failed for listed agents' : 'activated without model execution in three isolated sessions';
const report = { checkedAt: new Date().toISOString(), sessions, count: inventory.length, selected: selected.length, skills: inventory };
const sources = {
  'vercel-react-best-practices': ['vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'skills/react-best-practices/SKILL.md', 'MIT (skill frontmatter)', 'React/Next.js source and current docs'],
  'vercel-composition-patterns': ['vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'skills/composition-patterns/SKILL.md', 'MIT (skill frontmatter)', 'React source and current docs'],
  'web-design-guidelines': ['vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'skills/web-design-guidelines/SKILL.md', 'Not declared in fetched skill; linked guidelines MIT', 'Source/screenshots; pinned guideline reference'],
  'vercel-optimize': ['vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'skills/vercel-optimize/SKILL.md', 'Not declared in fetched skill', 'Vercel metrics and scripts; not applicable to current Netlify host'],
  'writing-guidelines': ['vercel-labs/agent-skills', '18e8440f8e9eebe072fe1617bf19af957e942a97', 'skills/writing-guidelines/SKILL.md', 'Not declared in fetched skill', 'Public guideline fetch and prose'],
  'frontend-design': ['vercel-labs/open-agents', '71cac9f3874b3fcd0082a3f3db7ce63db87feafd', '.agents/skills/frontend-design/SKILL.md', 'MIT (repository LICENSE.md)', 'Source/screenshots; project design rules take precedence'],
};
for (const [id, [repo, commit, file, license, tools]] of Object.entries(sources)) {
  const response = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${file}`);
  if (!response.ok) throw Error(`Public source lookup failed for ${id}`);
  const text = await response.text();
  const remoteBody = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
  const localBody = registry.data.find(s => s.id === id)?.content.trim();
  const item = inventory.find(s => s.id === id);
  if (item) Object.assign(item, { repository: repo, upstreamCommit: commit, license, requiredTools: tools,
    sourceMatch: remoteBody === localBody, upstreamSha256: crypto.createHash('sha256').update(text).digest('hex') });
}
fs.writeFileSync(path.join(root, '.data/capability-audit/skills.json'), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(root, '.opencode/skills-lock.json'), JSON.stringify({ format: 'matba3ty-skill-inventory-v1', checkedAt: report.checkedAt,
  skills: inventory.map(({ id, sha256, repository, upstreamCommit, license, sourceMatch, verification }) => ({ id, sha256, repository, upstreamCommit, license, sourceMatch, verification })) }, null, 2));
const escape = text => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
const allActivated = selected.every(skill => !skill.failures?.length && skill.activations?.length === 3);
const lines = ['# OpenCode skills inventory', '', `Checked ${report.checkedAt}. ${inventory.length} skills are registered; ${selected.length} relevant skills were tested for activation. Result: ${allActivated ? 'all selected activations passed' : 'incomplete; see failure entries'}.`, '', 'Activation uses the local OpenCode API with `resume: false`; no model inference, executable skill script, external upload or provider purchase occurs. Registration and activation do not establish task quality or script compatibility. Content hashes pin the observed instruction bodies.', '', 'The complete local evidence is `.data/capability-audit/skills.json`. Existing global installations were not overwritten. Six new project-authored skills fill business, operations, publishing, search, manual and release gaps; their local source is the reviewed project commit rather than an external package.', '', '| ID | Scope / purpose | Candidate source / version | Candidate license | Verification | Required tools / limits |', '|---|---|---|---|---|---|', ...inventory.map(s => `| ${escape(s.id)} | ${s.source}; ${escape(s.description)} | ${s.repository ? `${s.repository}@${s.upstreamCommit}; upstream body ${s.sourceMatch ? 'matches' : 'differs; installed provenance remains unverified'}; ` : 'Upstream not established; '}SHA-256 ${s.sha256} | ${s.license || (s.id.startsWith('mb-') ? 'Project-authored; no external license asserted' : 'Not verified')} | ${s.verification} | ${escape(s.requiredTools || 'Task-specific; supporting scripts not executed by this audit')} |`), '', '## Source and installation decisions', '', `- All five requested Vercel skills and frontend-design are registered. ${allActivated ? 'Selected activation checks passed.' : 'Activation verification is incomplete.'} No duplicate collection was installed and no global skill was silently replaced.`, '- Reviewed the maintained public repositories at the commits in the table. Candidate metadata is distinct from installed provenance when bodies differ. The agent-skills root has no license file in the returned tree; per-skill and missing declarations are recorded separately.', '- The existing frontend-design definition differs from the open-agents candidate. Preserve the current definition and Matba3ty art-direction rules; do not import generic effects contrary to the brand.', '- The pinned web-interface-guidelines reference is vercel-labs/web-interface-guidelines@434b7f91364665f2f733b310ec54809bf8f37937 (MIT); retrieved command digest d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234.', '- No external skill installation command was needed. Installation/optimization scripts were not executed; review their safety and account scope before use.', '', '## Limits', '', '- A registry shows only the winning definition. Complete duplicate-source and reference validation are separate from activation.', '- Successful activation grants no shell or external-write permission. Only three representative agents were tested, not every role/skill pair.', '- Local Qwen is registered but port 8080 had no listener. No local inference is verified.', '- Context7 worked; tool account status and physical devices need dated task evidence.', ''];
fs.writeFileSync(path.join(root, 'docs/development/opencode-skills-inventory.md'), lines.join('\n'));
console.log(JSON.stringify({ registered: inventory.length, tested: selected.length, failures: selected.filter(s => s.failures?.length).map(s => ({ id: s.id, agents: s.failures })) }));
if (selected.some(skill => skill.failures?.length || skill.activations?.length !== 3)) process.exitCode = 1;
}
main().catch(() => { console.error('Skill audit could not complete; inspect local evidence without sharing private diagnostics.'); process.exitCode = 1; });
