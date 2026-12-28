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

export function content(source) {
  const text = read(source).trim();
  assert.ok(text, `Empty source: ${source}`);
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
export function skillFiles({ name: skill, publicFiles }) {
  assert.ok(Array.isArray(publicFiles) && publicFiles.includes('SKILL.md'), `Missing public file list: ${skill}`);
  const folder = path.join(ROOT, 'skills', skill);
  assert.equal(fs.realpathSync(folder), folder);
  const entries = fs.readdirSync(folder, { recursive: true, withFileTypes: true });
  assert.ok(entries.every(e => e.isDirectory() || e.isFile()), `Unexpected link in ${skill}`);
  const paths = entries.filter(e => e.isFile()).map(e =>
    path.relative(folder, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  assert.deepEqual(paths.sort(), [...publicFiles].sort(), `Check the public file list of ${skill}`);
  // A packaged reference must be reachable from the skill, including nested checklists.
  const reachable = new Set(['SKILL.md']);
  for (const file of reachable) {
    if (!file.endsWith('.md')) continue;
    for (const [, ref] of read(`skills/${skill}/${file}`).matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(?:https?:|#)/.test(ref)) continue;
      const target = path.posix.join(path.posix.dirname(file), ref);
      assert.ok(paths.includes(target), `Missing link target: ${ref}`);
      reachable.add(target);
    }
  }
  for (const file of paths) {
    if (file.startsWith('references/')) assert.ok(reachable.has(file), `Unlinked reference: ${file}`);
  }
  checkSkillHeader(read(`skills/${skill}/SKILL.md`), skill);
  return paths;
}

function unique(values, label) {
  assert.ok(Array.isArray(values) && new Set(values).size === values.length, `Invalid or duplicate ${label}`);
  for (const id of values) assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `Invalid ${label}: ${id}`);
}

export const nativeName = role => role.nativeName ?? `squad-${role.slug}`;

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

export function loadManifest() {
  const m = JSON.parse(read('squad.manifest.json'));
  assert.equal(m.schemaVersion, 3, 'Expected schemaVersion 3. Use the scripts from the same release.');
  assert.ok(m.squads?.length && m.roles?.length && m.profiles?.length, 'Missing squads, roles or profiles');
  assert.match(m.version, /^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i, 'Invalid version');
  unique(m.squads.map(s => s.id), 'squad');
  unique(m.roles.map(r => r.slug), 'role');
  unique(m.roles.map(nativeName), 'native role name');
  unique(m.skills.map(s => s.name), 'skill');
  unique(m.profiles.map(p => p.id), 'profile');
  for (const sk of m.skills) {
    assert.equal(sk.path, `skills/${sk.name}`);
    unique(sk.squads, 'skill membership');
    if ('orca' in sk) assert.equal(typeof sk.orca, 'boolean', `Invalid Orca flag: ${sk.name}`);
    if (sk.scope === 'maintenance') assert.ok(!sk.orca && !sk.squads.length, 'Maintenance is opt-in only');
    else assert.ok(sk.squads.length, `Missing squad for skill: ${sk.name}`);
    for (const id of sk.squads) assert.ok(m.squads.some(s => s.id === id), `Unknown skill squad: ${id}`);
  }
  for (const role of m.roles) {
    assert.match(nativeName(role), /^squad-/, 'Native role name must start with squad-');
    assert.ok(m.squads.some(s => s.id === role.squad), `Unknown role squad: ${role.slug}`);
    assert.equal(role.path, `roles/${role.slug}`);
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
    assert.ok(`squad-${p.id}`.length <= 64, `Skill name too long: ${p.id}`);
    selectTeam(m, p.id);
    assert.ok(['plan', 'delivery'].includes(p.mode) && p.when?.trim(), `Invalid profile: ${p.id}`);
    assert.match(p.workflow, /^workflows\/[a-z0-9-]+\.md$/);
    unique(p.coreSkills ?? [], 'core skill');
    for (const name of p.coreSkills ?? []) {
      const sk = m.skills.find(s => s.name === name);
      assert.ok(sk?.squads.includes(p.squad) && Array.isArray(sk.publicFiles) && sk.publicFiles.includes('SKILL.md'), `Invalid core skill: ${name}`);
    }
  }
  selectTeam(m, m.defaultProfile);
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

export function orcaSoul(manifest, role) {
  const team = manifest.squads.find(s => s.id === role.squad);
  assert.ok(team?.orcaProfile, `No Orca adapter selected for ${role.squad}`);
  const parts = [`# ${role.defaultName}`, job(role, 'delivery')];
  if (role.kind === 'coordinator') {
    const { profile } = selectTeam(manifest, team.orcaProfile);
    parts.push(coordination(profile), content(`hosts/orca/${team.id}.md`));
  } else {
    parts.push('运行配置由总控核验。按授权范围工作，不转派，不自审。提交、推送或发布须另获用户明确授权。收到暂停要求立即停止，向委派人回报。');
  }
  return parts.join('\n\n') + '\n';
}
