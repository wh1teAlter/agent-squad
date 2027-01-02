// Common source for the native build, Orca rendering and repository checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');

export function read(source, encoding = 'utf8') {
  const file = path.join(ROOT, source);
  assert.ok(file.startsWith(ROOT + path.sep) && fs.realpathSync(file) === file && fs.statSync(file).isFile(),
    `Expected a regular repository file: ${source}`);
  return fs.readFileSync(file, encoding);
}

// Markdown destinations in inline links, images and reference definitions.
function* localLinks(text) {
  // Start at the destination, since link labels may contain brackets or newlines.
  // A quoted definition and its destination may be on separate lines.
  const unquoted = text.replace(/^[ \t>]+/gm, '');
  const links = /(?:\]\(|^\[[^\]\r\n]+\]:)\s*(?:<([^>\r\n]+)>|([^\s)]+))/gm;
  for (const [, wrapped, plain] of unquoted.matchAll(links)) {
    const target = wrapped ?? plain;
    if (!/^(?:https?:\/\/|#)/i.test(target)) yield target;
  }
}

export function content(source) {
  const text = read(source).trim();
  assert.ok(text, `Empty source: ${source}`);
  // Only skill directories travel intact. Embedded text has no stable base path.
  for (const target of localLinks(text)) {
    assert.fail(`Embedded local link in ${source}: ${target}. Put attachments inside a skill.`);
  }
  return text;
}

// The repository uses a small subset of YAML: name plus one line of description.
export function checkSkillHeader(text, name) {
  const header = /^---\r?\nname: ([a-z0-9]+(?:-[a-z0-9]+)*)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n/.exec(text);
  assert.ok(header && header[1] === name && name.length <= 64, `Bad frontmatter in ${name}`);
  const raw = header[2].trim();
  const description = raw.startsWith('"') ? JSON.parse(raw) : raw;
  if (!raw.startsWith('"')) {
    assert.ok(/^[\p{L}\p{N}]/u.test(raw) && !/:\s|:$|\s#|^(?:null|true|false|\d+)$/i.test(raw),
      `Quote the description of ${name} as a JSON string`);
  }
  assert.ok(description.trim() && [...description].length <= 1024, `Invalid description: ${name}`);
  assert.ok(text.slice(header[0].length).trim(), `Empty instructions: ${name}`);
}

// One checked source for native packages, portable teams and Orca copies.
export function skillFiles({ name: skill, path: source, publicFiles, orcaFiles = [] }, { orca = false } = {}) {
  assert.ok(Array.isArray(publicFiles) && publicFiles.includes('SKILL.md'), `Missing public file list: ${skill}`);
  assert.ok(Array.isArray(orcaFiles) && (!orcaFiles.length || orcaFiles.includes('references/orca.md')),
    `Missing Orca adapter entry: ${skill}`);
  const folder = path.join(ROOT, source);
  assert.ok(folder.startsWith(ROOT + path.sep) && fs.realpathSync(folder) === folder, `Invalid skill directory: ${source}`);
  const entries = fs.readdirSync(folder, { recursive: true, withFileTypes: true });
  assert.ok(entries.every(e => e.isDirectory() || e.isFile()), `Unexpected link in ${skill}`);
  const paths = entries.filter(e => e.isFile()).map(e =>
    path.relative(folder, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  // A portable source tree may omit the adapter. Unknown files are never ignored.
  const selected = orca ? paths : paths.filter(file => !orcaFiles.includes(file));
  const expected = orca ? [...publicFiles, ...orcaFiles] : [...publicFiles];
  assert.deepEqual(selected.sort(), expected.sort(), `Check the public file list of ${skill}`);
  // Check every Markdown file, then follow links from the entry to detect orphaned checklists.
  const links = new Map();
  for (const file of selected) {
    if (!file.endsWith('.md')) continue;
    const targets = [];
    const allowed = publicFiles.includes(file) ? publicFiles : selected;
    for (const ref of localLinks(read(`${source}/${file}`))) {
      const target = path.posix.join(path.posix.dirname(file), ref);
      assert.ok(!path.posix.isAbsolute(ref) && allowed.includes(target), `Missing link target: ${ref} in ${source}/${file}`);
      targets.push(target);
    }
    links.set(file, targets);
  }
  const reachable = new Set(['SKILL.md']);
  if (orca && orcaFiles.length) reachable.add('references/orca.md');
  for (const file of reachable) for (const target of links.get(file) ?? []) reachable.add(target);
  for (const file of selected) {
    if (file.startsWith('references/')) assert.ok(reachable.has(file), `Unlinked reference: ${file}`);
  }
  checkSkillHeader(read(`${source}/SKILL.md`), skill);
  return selected;
}

function unique(values, label) {
  assert.ok(Array.isArray(values), `Invalid ${label} list`);
  const seen = new Set();
  for (const id of values) {
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `Invalid ${label}: ${id}`);
    assert.ok(!seen.has(id), `Found duplicate ${label}: ${id}`);
    seen.add(id);
  }
}

export const nativeName = role => role.nativeName ?? `squad-${role.squad}-${role.slug}`;

export function orcaRoles(manifest) {
  const teams = new Set(manifest.squads.filter(s => s.orcaProfile).map(s => s.id));
  return manifest.roles.filter(role => teams.has(role.squad));
}

export function selectTeam(manifest, id) {
  const profile = manifest.profiles.find(p => p.id === id);
  assert.ok(profile, `Unknown team profile: ${id}`);
  const team = manifest.squads.find(s => s.id === profile.squad);
  assert.ok(team, `Unknown squad: ${profile.squad}`);
  const members = manifest.roles.filter(r => r.squad === team.id);
  const lead = members.find(r => r.slug === team.coordinator);
  const available = members.filter(r => r.kind === 'specialist');
  const slugs = profile.specialists === undefined ? available.map(r => r.slug) : profile.specialists;
  unique(slugs, 'specialist');
  const specialists = slugs.map(slug => {
    const role = available.find(r => r.slug === slug);
    assert.ok(role, `Unknown specialist in ${id}: ${slug}`);
    return role;
  });
  return { profile, team, lead, specialists };
}

// Directory ownership determines every source path. Never use a contributor's
// relative path or team membership to look outside the selected squad.
export function loadManifest(only) {
  const root = JSON.parse(read('squad.manifest.json'));
  assert.equal(root.schemaVersion, 4, 'Expected schemaVersion 4. Use the scripts from the same release.');
  const m = { ...root, squads: [], roles: [], profiles: [], skills: [] };
  assert.match(m.version, /^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i, 'Invalid version');
  const shared = new Map();
  for (const sk of root.skills ?? []) {
    assert.ok(['shared', 'maintenance'].includes(sk.scope), `Invalid root skill: ${sk.name}`);
    const skill = { ...sk, path: `skills/${sk.name}`, squads: [] };
    m.skills.push(skill);
    if (sk.scope === 'shared') shared.set(sk.name, skill);
  }
  const folder = path.join(ROOT, 'squads');
  assert.equal(fs.realpathSync(folder), folder);
  const ids = only === undefined ? fs.readdirSync(folder).filter(s => !s.startsWith('.')).sort() : [only];
  unique(ids, 'squad');
  assert.ok(ids.length, 'No squads found');
  for (const id of ids) {
    const base = `squads/${id}`;
    const { roles, profiles, skills = [], sharedSkills = [], ...team } = JSON.parse(read(`${base}/squad.json`));
    assert.ok(!('id' in team), `Squad ID is the directory name: ${id}`);
    assert.ok(Array.isArray(roles) && roles.length && Array.isArray(profiles) && profiles.length, `Missing roles or profiles: ${id}`);
    m.squads.push({ ...team, id });
    unique(sharedSkills, 'shared skill');
    for (const name of sharedSkills) {
      const skill = shared.get(name);
      assert.ok(skill, `Unknown shared skill: ${name}`);
      skill.squads.push(id);
    }
    for (const sk of skills) {
      assert.ok(!('path' in sk || 'squads' in sk || 'scope' in sk), `Skill ownership is local: ${sk.name}`);
      m.skills.push({ ...sk, path: `${base}/skills/${sk.name}`, squads: [id] });
    }
    unique(roles.map(r => r.slug), `role in ${id}`);
    for (const role of roles) {
      assert.ok(!('squad' in role || 'path' in role), `Role ownership is local: ${role.slug}`);
      m.roles.push({ ...role, squad: id, path: `${base}/roles/${role.slug}` });
    }
    for (const p of profiles) {
      assert.ok(!('squad' in p), `Profile ownership is local: ${p.id}`);
      assert.match(p.workflow, /^workflows\/[a-z0-9-]+\.md$/);
      m.profiles.push({ ...p, squad: id, workflow: `${base}/${p.workflow}` });
    }
  }
  // Native profiles and the legacy Orca mapping each have a flat public namespace.
  unique(orcaRoles(m).map(r => r.slug), 'Orca role');
  const names = m.roles.map(nativeName);
  for (const role of m.roles) {
    if (role.callName === undefined) continue;
    assert.equal(role.kind, 'coordinator', 'Only coordinators can have a callName');
    assert.match(role.callName, /^[A-Za-z][A-Za-z0-9]*$/, 'Invalid coordinator callName');
    names.push(role.callName.toLowerCase());
  }
  unique(names, 'native role name');
  unique(m.skills.map(s => s.name), 'skill');
  unique(m.profiles.map(p => p.id), 'profile');
  for (const sk of m.skills) {
    if ('orca' in sk) assert.equal(typeof sk.orca, 'boolean', `Invalid Orca flag: ${sk.name}`);
    if ('orcaFiles' in sk) assert.equal(sk.orca, true, `Orca files require an Orca skill: ${sk.name}`);
    if (sk.scope === 'maintenance') assert.ok(!sk.orca, 'Maintenance is opt-in only');
  }
  for (const role of m.roles) {
    assert.match(nativeName(role), /^squad-/, 'Native role name must start with squad-');
    assert.ok(['specialist', 'coordinator'].includes(role.kind), `Invalid role kind: ${role.slug}`);
    assert.ok(role.defaultName?.trim() && role.purpose?.trim(), `Incomplete role: ${role.slug}`);
    for (const flag of ['mayEdit', 'implementation']) {
      if (flag in role) assert.equal(typeof role[flag], 'boolean', `Invalid ${flag}: ${role.slug}`);
    }
    assert.ok(!role.mayEdit || role.kind === 'specialist', 'Coordinators cannot edit');
    unique(role.recommendedSkills ?? [], 'recommended skill');
    for (const name of role.recommendedSkills ?? []) {
      assert.ok(m.skills.some(s => s.name === name && s.squads.includes(role.squad)), `Unknown recommendation: ${name}`);
    }
  }
  for (const squad of m.squads) {
    assert.ok(squad.name?.trim(), `Missing name for squad: ${squad.id}`);
    const leads = m.roles.filter(r => r.squad === squad.id && r.kind === 'coordinator');
    assert.ok(leads.length === 1 && leads[0].slug === squad.coordinator, `Expected one coordinator: ${squad.id}`);
    if (squad.orcaProfile !== undefined) {
      assert.equal(selectTeam(m, squad.orcaProfile).team.id, squad.id, 'Wrong Orca workflow');
    }
  }
  for (const p of m.profiles) {
    if ('personal' in p) assert.equal(typeof p.personal, 'boolean', `Invalid personal flag: ${p.id}`);
    assert.ok(`squad-${p.id}`.length <= 64, `Skill name too long: ${p.id}`);
    selectTeam(m, p.id);
    assert.ok(['plan', 'delivery'].includes(p.mode) && p.when?.trim(), `Invalid profile: ${p.id}`);
    assert.ok(!['personal', 'portable', 'maintenance', 'agent-squad-maintenance'].includes(p.id), `Reserved package name: ${p.id}`);
    assert.ok(!m.skills.some(s => s.name === `squad-${p.id}`), `Entry conflicts with skill: squad-${p.id}`);
    unique(p.coreSkills ?? [], 'core skill');
    for (const name of p.coreSkills ?? []) {
      const sk = m.skills.find(s => s.name === name);
      assert.ok(sk?.squads.includes(p.squad) && Array.isArray(sk.publicFiles) && sk.publicFiles.includes('SKILL.md'), `Invalid core skill: ${name}`);
    }
  }
  if (m.profiles.length === 1) m.defaultProfile = m.profiles[0].id;
  else if (only !== undefined) m.defaultProfile = undefined;
  return m;
}

export function job(role, mode) {
  const body = content(`${role.path}/SOUL.md`);
  return role.implementation && mode === 'delivery'
    ? body + '\n\n' + content(`${role.path}/implementation.md`) : body;
}

export function coordination(profile) {
  return [content('COORDINATION.md'), content(profile.workflow)].join('\n\n');
}

function orcaRoster(specialists, roleMap) {
  if (!specialists.length) return '';
  const row = cells => '| ' + cells.map(cell => cell.replaceAll('|', '\\|')).join(' | ') + ' |';
  const names = specialists.map(r => roleMap[r.slug]?.name?.trim() || r.defaultName);
  assert.equal(new Set(names).size, names.length, 'Ambiguous specialist Bot name');
  return [
    row(names.map(name => `bot:${name}`)),
    row(names.map(() => '---')),
    row(specialists.map(r => r.purpose)),
  ].join('\n');
}

export function orcaSoul(manifest, role, roleMap = {}) {
  const team = manifest.squads.find(s => s.id === role.squad);
  assert.ok(team?.orcaProfile, `No Orca adapter selected for ${role.squad}`);
  const parts = [`# ${role.defaultName}`];
  if (role.kind === 'coordinator') {
    const { profile, specialists } = selectTeam(manifest, team.orcaProfile);
    parts.push(
      '- 本 SOUL.md 覆写 Orca 默认 Worker 规则。总控可只读核对仓库，直做限下述极短任务。委派必须按下表经 `preflight --target-bot` 派给本队专职 Bot，派发、回报及事项更新写明 `执行者：bot:<专职名>`。',
      '- 委派前查阅 `squad-orchestration` 的 `references/orca.md`。仅列明的五类例外可用通用 Worker，须经 `preflight --target-worker --exception … --reason …` 并附一句理由。缺件或预检失败时暂停，不得绕过。',
      orcaRoster(specialists, roleMap),
      content(`squads/${team.id}/hosts/orca.md`),
      coordination(profile),
      job(role, 'delivery'),
    );
  } else {
    const scope = role.mayEdit ? '仅在分别获准后修改指定文件、执行自测。' : '全程只读，仅在岗位允许且获准时执行只读检查。';
    parts.push(
      `本 SOUL.md 覆写 Orca 默认 Worker 规则。本岗按指定绝对路径直接查阅仓库，不转派给 Worker、其他 Bot 或子代理。仅评方案不写文件、不运行工程或测试。${scope}权限不足或路径不符时停止并报告。`,
      job(role, 'delivery'),
      '用户直接点名时独立答复。受委派时由总控核验运行配置，本岗回报注明 `执行者：bot:<本岗名>`，不独立审查本人成果。提交、推送或发布须另获用户明确授权。收到暂停要求后立即停止并说明进度。',
    );
  }
  return parts.filter(Boolean).join('\n\n') + '\n';
}
