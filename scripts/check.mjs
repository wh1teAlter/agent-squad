#!/usr/bin/env node
/**
 * Repository hygiene, generic de-branding, strict structural whitelists, UUID guard,
 * multi-squad manifest integrity, link check, stale-script check, and unit tests.
 *
 * Keeps the public repo completely free of personal/org literals. Maintainers may
 * optionally supply local private terms via gitignored `local.mapping.json` (`bannedTerms`)
 * or the `ORCA_SQUAD_EXTRA_BANNED_TERMS` env var (comma-separated).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ROOT, content, loadManifest, skillFiles, job, orcaRoles, orcaSoul, coordination } from './definitions.mjs';
import { renderOptionalRules } from './build.mjs';
const EXAMPLE_MAPPING = path.join(ROOT, 'local.mapping.example.json');
const LOCAL_MAPPING = path.join(ROOT, 'local.mapping.json');

// Generic legacy orchestration terms (public/non-private), constructed so check.mjs self-scans cleanly.
const GENERIC_LEGACY_TERMS = [
  ['hub', 'orchestration'].join('-'),
  ['team', 'collab', 'sop'].join('-'),
  ['dispatch', 'policy.md'].join('-'),
  ['guarded', 'worker', 'start'].join('-'),
  ['implementation', 'task'].join('-'),
];

const STALE_PY_REFS = [
  ['runtime_inspect', 'py'].join('.'),
  ['scripts/check', 'py'].join('.'),
  ['scripts/sync', 'py'].join('.'),
  ['test_runtime_inspect', 'py'].join('.'),
  ['python3', '-B'].join(' '),
];

// Character-class regexes detect absolute home paths without matching their own source literals.
const FORBIDDEN_ABS_HOME_PATTERNS = [
  { label: 'macOS home path', re: /\/[U]sers\//i },
  { label: 'Linux home path', re: /\/[h]ome\//i },
  { label: 'Windows home path', re: /[A-Za-z]:\\+[U]sers\\+/i },
];

const TILDE_PATH_RE = /~\/[A-Za-z0-9._-]+(?:\/[^\s"'`<>()[\],;:（）「」【】、，；：]*)?/g;
const ALLOWED_TILDE_PREFIX_RE = /^~\/(?:\.orca|\.agents|\.agent-squad\/skills|\.claude|\.codex|\.config|\.gemini)(?:\/|$)/;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/gi;
const ALLOWED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'users.noreply.github.com',
]);

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

const ALLOWED_ROLE_FILES = new Set([
  'SOUL.md',
  'implementation.md',
  'memory/engineering-principles.md',
]);
const ALLOWED_ROLE_DIRS = new Set(['memory']);

const FORBIDDEN_REPO_FILENAMES = new Set([
  ['bot', 'json'].join('.'),
  ['MEMORY', 'md'].join('.'),
  ['AGENTS', 'md'].join('.'),
  ['CLAUDE', 'md'].join('.'),
]);

const FORBIDDEN_ROLE_SPEC_BLOCKS = [
  '## 阶段交接',
  '## 总控什么时候换新对话',
  '通用启动 Prompt 模板',
  '### 下游对话与 Worker 用完即关',
  '## 下游对话与 Worker 用完即关',
  'orca bot chats close',
  'orca orchestration worker-release',
  'orca chat rename',
];

const COORDINATOR_SESSION_HANDOFF_RE = /(?:换新对话|切分总控对话|阶段交接)/;
const COORDINATOR_HANDOFF_PROMPT_RE = /启动\s*Prompt/i;
const COORDINATOR_CHAT_NAMING_RE = /(?:下游(?:任务)?对话.*命名|清晰命名|<项目\s*·\s*任务>)/;
const COORDINATOR_CLOSE_ON_DONE_RE = /(?:关闭(?:或|与|和|并|\/)释放|用完即关)/;
const SPECIALIST_FORBIDDEN_COORDINATOR_RULES_RE = /(?:换新对话|切分总控对话|启动\s*Prompt|用完的(?:下游)?(?:专职\s*Bot\s*)?对话|下游对话与\s*Worker\s*用完即关|关闭(?:或|\/)释放|用完即关)/i;

function walkAll(dir, { skipNames = new Set() } = {}) {
  const out = [];
  function walk(cur) {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (skipNames.has(entry.name)) continue;
      const full = path.join(cur, entry.name);
      out.push(full);
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        walk(full);
      }
    }
  }
  walk(dir);
  out.sort();
  return out;
}

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

export function loadExtraBannedTerms({ localMappingPath = LOCAL_MAPPING, env = process.env } = {}) {
  const terms = [];
  const seen = new Set();

  function addTerm(raw) {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      terms.push(trimmed);
    }
  }

  if (localMappingPath && fs.existsSync(localMappingPath)) {
    const parsed = JSON.parse(fs.readFileSync(localMappingPath, 'utf8'));
    if (parsed && parsed.bannedTerms !== undefined) {
      assert.ok(Array.isArray(parsed.bannedTerms), 'local.mapping.json bannedTerms must be an array of strings');
      for (const item of parsed.bannedTerms) {
        assert.ok(typeof item === 'string', 'local.mapping.json bannedTerms entries must be strings');
        addTerm(item);
      }
    }
  }

  const rawEnv = env?.ORCA_SQUAD_EXTRA_BANNED_TERMS || '';
  if (rawEnv) {
    for (const part of rawEnv.split(',')) {
      addTerm(part);
    }
  }

  return terms;
}

function checkNoRealUuids(text, rel) {
  for (const match of text.matchAll(UUID_RE)) {
    if (match[0].toLowerCase() !== NIL_UUID) {
      throw new assert.AssertionError({
        message: `Non-nil UUID found in public file ${rel}`,
      });
    }
  }
}

export function checkTextHygiene(filePath, extraBannedTerms = []) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lower = text.toLowerCase();
  const rel = toPosix(path.relative(ROOT, filePath));

  for (const { label, re } of FORBIDDEN_ABS_HOME_PATTERNS) {
    if (re.test(text)) {
      throw new assert.AssertionError({
        message: `Forbidden ${label} found in ${rel}`,
      });
    }
  }

  for (const match of text.matchAll(TILDE_PATH_RE)) {
    const token = match[0];
    if (!ALLOWED_TILDE_PREFIX_RE.test(token)) {
      throw new assert.AssertionError({
        message: `Non-allowlisted home-relative path ${JSON.stringify(token)} found in ${rel}`,
      });
    }
  }

  for (const term of GENERIC_LEGACY_TERMS) {
    if (lower.includes(term.toLowerCase())) {
      throw new assert.AssertionError({
        message: `Forbidden legacy term ${JSON.stringify(term)} found in ${rel}`,
      });
    }
  }

  for (let i = 0; i < extraBannedTerms.length; i += 1) {
    const term = extraBannedTerms[i];
    if (lower.includes(term.toLowerCase())) {
      throw new assert.AssertionError({
        message: `External banned term #${i + 1} (len=${term.length}) matched in ${rel}`,
      });
    }
  }

  if (text.includes('@')) {
    for (const match of text.matchAll(EMAIL_RE)) {
      const domain = match[1].toLowerCase();
      if (!ALLOWED_EMAIL_DOMAINS.has(domain)) {
        throw new assert.AssertionError({
          message: `Possible personal email (domain not allowlisted) found in ${rel}`,
        });
      }
    }
  }

  checkNoRealUuids(text, rel);
}

function checkNoStalePyRefs(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const rel = toPosix(path.relative(ROOT, filePath));
  for (const term of STALE_PY_REFS) {
    if (text.includes(term)) {
      throw new assert.AssertionError({
        message: `Stale Python script reference ${JSON.stringify(term)} found in ${rel}`,
      });
    }
  }
}

function checkLayout(manifest) {
  function check(dir, names, files = false) {
    const folder = path.join(ROOT, dir);
    const stat = fs.lstatSync(folder, { throwIfNoEntry: false });
    if (!stat && !names.length) return;
    assert.ok(stat?.isDirectory(), `Invalid source directory: ${dir}`);
    const entries = fs.readdirSync(folder, { withFileTypes: true });
    assert.ok(entries.every(e => files ? e.isFile() : e.isDirectory()), `Unexpected entry in ${dir}`);
    assert.deepEqual(entries.map(e => e.name).sort(), [...new Set(names)].sort(), `Check registered files in ${dir}`);
  }
  check('rules', ['chrome-testing.md'], true);
  check('skills', manifest.skills.filter(s => s.scope).map(s => s.name));
  for (const team of manifest.squads) {
    const base = `squads/${team.id}`;
    check(`${base}/roles`, manifest.roles.filter(r => r.squad === team.id).map(r => r.slug));
    check(`${base}/skills`, manifest.skills.filter(s => !s.scope && s.squads.includes(team.id)).map(s => s.name));
    check(`${base}/workflows`, manifest.profiles.filter(p => p.squad === team.id).map(p => path.basename(p.workflow)), true);
    check(`${base}/hosts`, team.orcaProfile ? ['orca.md'] : [], true);
  }
}

function checkOptionalRules() {
  const sources = new Map();
  const rules = renderOptionalRules(sources);
  assert.equal(rules.length, 1);
  const [{ id, description, materials }] = rules;
  assert.equal(id, 'chrome-testing');
  assert.equal(sources.size, 2);
  const fragment = sources.get('payload/rules/chrome-testing.fragment.md');
  const begin = '<!-- agent-squad rule:chrome-testing begin -->';
  const end = '<!-- agent-squad rule:chrome-testing end -->';
  assert.equal(fragment, `\n${begin}\n${content('rules/chrome-testing.md')}\n${end}\n`);
  assert.equal(fragment.split(begin).length, 2);
  assert.equal(fragment.split(end).length, 2);
  const header = `---\ntrigger: always_on\ndescription: "${description}"\n---\n`;
  assert.equal(sources.get('payload/rules/chrome-testing.antigravity.md'), header + fragment);
  for (const kind of ['fragment', 'antigravity']) {
    const source = `payload/rules/chrome-testing.${kind}.md`;
    const sha256 = createHash('sha256').update(sources.get(source)).digest('hex');
    assert.deepEqual(materials[kind], { source, sha256 });
  }
  console.log('[OK] optional personal rule: fragment, Antigravity header and digests verified');
}

function checkSkills(manifest) {
  for (const sk of manifest.skills) {
    skillFiles(sk);
    if (sk.orcaFiles) skillFiles(sk, { orca: true });
    console.log(`[OK] skill ${sk.name}: frontmatter, public files and internal links verified`);
  }

  const inspector = path.join(ROOT, 'skills/squad-orchestration/scripts/runtime_inspect.mjs');
  assert.ok(fs.existsSync(inspector) && fs.statSync(inspector).isFile(), `Missing inspector script: ${inspector}`);
  if (process.platform !== 'win32') {
    assert.ok((fs.statSync(inspector).mode & 0o111) !== 0, `Inspector script must be executable: ${inspector}`);
  }
}

function checkRoles(manifest) {
  const roles = manifest.roles;

  for (const profile of manifest.profiles) coordination(profile);
  for (const role of roles) {
    const rdir = path.join(ROOT, role.path);
    assert.ok(fs.existsSync(rdir) && fs.lstatSync(rdir).isDirectory(), `Missing role dir: ${rdir}`);

    // Strict structural whitelist inside roles/<slug>/
    const foundFiles = new Set();
    for (const entryPath of walkAll(rdir)) {
      const lstat = fs.lstatSync(entryPath);
      const rel = toPosix(path.relative(rdir, entryPath));
      assert.ok(!lstat.isSymbolicLink(), `Symlink not allowed inside ${role.path}: ${rel}`);
      if (lstat.isDirectory()) {
        assert.ok(
          ALLOWED_ROLE_DIRS.has(rel),
          `Disallowed subdirectory inside ${role.path}: ${rel}`,
        );
      } else if (lstat.isFile()) {
        assert.ok(
          ALLOWED_ROLE_FILES.has(rel),
          `Disallowed file inside ${role.path}: ${rel}`,
        );
        foundFiles.add(rel);
      } else {
        throw new assert.AssertionError({ message: `Disallowed entry type inside ${role.path}: ${rel}` });
      }
    }
    assert.equal(foundFiles.has('implementation.md'), role.implementation === true,
      `Declare implementation.md exactly when present in ${rdir}`);
    const soulText = job(role, 'delivery');
    const epText = foundFiles.has('memory/engineering-principles.md')
      ? fs.readFileSync(path.join(rdir, 'memory/engineering-principles.md'), 'utf8') : '';
    assert.doesNotMatch(soulText + '\n' + epText, /母 Item|worker-start|orca bot |preflight --target-|MEMORY\.md/,
      `Host-only instructions in ${rdir}`);
    const squad = manifest.squads.find(s => s.id === role.squad);
    if (!squad.orcaProfile) continue;

    const rendered = orcaSoul(manifest, role);
    assert.ok(rendered.startsWith(`# ${role.defaultName}\n`), `Orca heading missing in ${rdir}`);
    assert.ok(rendered.split(/\r?\n/).filter(line => line.trim()).length <= 25, `Orca output exceeds 25 nonblank lines in ${rdir}`);
    for (const [docLabel, docText] of [['SOUL.md', soulText], ['memory/engineering-principles.md', epText]]) {
      for (const block of FORBIDDEN_ROLE_SPEC_BLOCKS) {
        assert.ok(
          !docText.includes(block),
          `${docLabel} must not duplicate session-handoff/naming/cleanup spec (${JSON.stringify(block)}) in ${rdir}`,
        );
      }
    }

    if (role.kind === 'coordinator') {
      assert.ok(rendered.includes('squad-orchestration') && role.recommendedSkills?.includes('squad-orchestration'),
        `Orca coordinator missing orchestration in ${rdir}`);
      for (const pattern of [COORDINATOR_SESSION_HANDOFF_RE, COORDINATOR_HANDOFF_PROMPT_RE,
        COORDINATOR_CHAT_NAMING_RE, COORDINATOR_CLOSE_ON_DONE_RE]) {
        assert.match(rendered, pattern, `Missing Orca handoff trigger in ${rdir}`);
      }
    } else {
      assert.ok(!rendered.includes('完成本回合四项运行配置核验')
        && !role.recommendedSkills?.includes('squad-orchestration')
        && !SPECIALIST_FORBIDDEN_COORDINATOR_RULES_RE.test(rendered)
        && !SPECIALIST_FORBIDDEN_COORDINATOR_RULES_RE.test(epText),
      `Specialist must not carry coordinator checks in ${rdir}`);
    }
  }

  console.log(`[OK] ${roles.length} roles, ${manifest.profiles.length} profiles, Orca compatibility checked`);
  return new Set(orcaRoles(manifest).map(r => r.slug));
}

function checkExampleMapping(validRoleSlugs) {
  const example = JSON.parse(fs.readFileSync(EXAMPLE_MAPPING, 'utf8'));
  assert.ok(example.roles && typeof example.roles === 'object', 'local.mapping.example.json missing roles object');
  const mappedSlugs = new Set(Object.keys(example.roles));
  for (const slug of mappedSlugs) {
    assert.ok(validRoleSlugs.has(slug), `local.mapping.example.json references unknown role: ${slug}`);
  }
  console.log(`[OK] local.mapping.example.json covers ${mappedSlugs.size} existing roles`);
}

function checkRepoFiles(extraBannedTerms) {
  const skipNames = new Set(['.git', '.backups', 'node_modules', 'local.mapping.json', '.sync-state.json']);
  const allEntries = walkAll(ROOT, { skipNames });
  const badMatches = [];
  const pyMatches = [];
  let scannedFiles = 0;

  for (const entry of allEntries) {
    const lstat = fs.lstatSync(entry);
    const base = path.basename(entry);
    const rel = toPosix(path.relative(ROOT, entry));
    if (FORBIDDEN_REPO_FILENAMES.has(base)) {
      badMatches.push(rel);
    }
    if (base.endsWith('.py')) {
      pyMatches.push(rel);
    }
    if (lstat.isFile()) {
      checkTextHygiene(entry, extraBannedTerms);
      if (rel !== 'CHANGELOG.md') {
        checkNoStalePyRefs(entry);
      }
      scannedFiles += 1;
    }
  }

  assert.equal(
    badMatches.length,
    0,
    `Runtime/personal file must not exist in repo: ${badMatches.join(', ')}`,
  );
  assert.equal(
    pyMatches.length,
    0,
    `Obsolete Python file must not exist in repo: ${pyMatches.join(', ')}`,
  );
  console.log(
    `[OK] repo-wide hygiene (${scannedFiles} files incl. check.mjs), tilde/email/UUID guards & stale-reference checks passed`,
  );
}

function discoverTests() {
  const testsDir = path.join(ROOT, 'tests');
  assert.ok(fs.existsSync(testsDir) && fs.statSync(testsDir).isDirectory(), 'Missing tests/ directory');
  const files = fs.readdirSync(testsDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .sort()
    .map((name) => path.join(testsDir, name));
  assert.ok(files.length >= 1, 'Expected at least one *.test.mjs file under tests/');
  return files;
}

function main() {
  const manifest = loadManifest();
  const extraBannedTerms = loadExtraBannedTerms();
  if (extraBannedTerms.length > 0) {
    console.log(`[OK] external banned-term guard active (${extraBannedTerms.length} term(s))`);
  }

  checkLayout(manifest);
  checkOptionalRules();
  checkSkills(manifest);
  const validRoleSlugs = checkRoles(manifest);
  checkExampleMapping(validRoleSlugs);
  checkRepoFiles(extraBannedTerms);

  const testFiles = discoverTests();
  execFileSync(process.execPath, ['--test', ...testFiles], { stdio: 'inherit' });
  console.log('[OK] all checks passed');
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  main();
}
