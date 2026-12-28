import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build, buildOrcaPreview, buildPortable } from '../scripts/build.mjs';
import { checkSkillHeader, loadManifest, nativeName, selectTeam } from '../scripts/definitions.mjs';
import { collectPairs } from '../scripts/sync.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (base, name) => fs.readFileSync(path.join(base, name), 'utf8');
const roles = ['godot-producer', 'godot-ui-techart-engineer', 'godot-qa-engineer'];

function fresh(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-build-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  return tmp;
}

test('native roles, Orca preview and sync share complete duties, including role boundaries', t => {
  const tmp = fresh(t);
  const orca = path.join(tmp, 'orca');
  buildOrcaPreview(orca);
  const m = loadManifest();
  const mapping = JSON.parse(read(root, 'local.mapping.example.json'));
  const pairs = collectPairs(m, mapping);
  for (const role of m.roles) {
    if (!m.squads.find(s => s.id === role.squad).orcaProfile) continue;
    const file = `${role.path}/SOUL.md`;
    const rendered = read(orca, file);
    assert.ok(rendered.includes(read(root, file).trim()));
    if (role.implementation) assert.ok(rendered.includes(read(root, `${role.path}/implementation.md`).trim()));
    const json = JSON.parse(read(orca, `${role.path}/role.json`));
    assert.deepEqual(json.recommendedSkills, role.recommendedSkills ?? []);
    assert.equal(json.purpose, role.purpose);
    if (mapping.roles[role.slug]) {
      const pair = pairs.find(x => x.repoPath === path.join(root, file));
      assert.equal(pair.expectedBytes.toString(), rendered);
    }
  }
  for (const p of m.profiles) {
    const dst = path.join(tmp, 'native-' + p.id);
    build(dst, p.id);
    const { lead, specialists } = selectTeam(m, p.id);
    const entry = read(dst, 'entry.md');
    assert.ok(entry.includes(read(root, p.workflow).trim()));
    assert.match(entry, /begin -->\n[^\n]+其他任务和受委派岗位请忽略本段/);
    if (p.mode === 'plan') assert.match(entry, /本项目文件.*技能的正文和附件/);
    for (const role of [lead, ...specialists]) {
      const name = nativeName(role);
      const job = read(root, `${role.path}/SOUL.md`).trim();
      const body = read(dst, `claude/${name}.md`).split('---\n').slice(2).join('---\n').trim();
      assert.ok(body.includes(job));
      assert.ok(read(dst, `antigravity/${name}.md`).endsWith(body + '\n'));
      if (role === lead) assert.ok(entry.includes(body));
      else assert.ok(read(dst, `codex/${name}.toml`).includes(JSON.stringify(body)));
      if (role.implementation) {
        assert.equal(body.includes(read(root, `${role.path}/implementation.md`).trim()), p.mode === 'delivery');
      }
    }
  }
});

test('bundle is repeatable, neutral on disk, and selects shared paths only once', t => {
  const tmp = fresh(t);
  const first = path.join(tmp, 'first');
  const second = path.join(tmp, 'second');
  const bundle = build(first);
  assert.deepEqual(build(second), bundle);
  assert.deepEqual(JSON.parse(read(first, 'bundle.json')), bundle);
  assert.equal(read(first, 'IMPORT.md'), read(root, 'PROJECT.md'));
  assert.equal(new Set(bundle.files.map(f => f.target)).size, bundle.files.length);
  const forClient = client => new Set(bundle.files.filter(f => f.clients.includes(client)).map(f => f.target));
  const cx = forClient('codex');
  const ag = forClient('antigravity');
  const cc = forClient('claude');
  const m = loadManifest();
  assert.equal(bundle.sourceVersion, m.version);
  assert.equal(bundle.status, 'stable');
  const { profile, specialists } = selectTeam(m, bundle.profile);
  const methods = m.skills.filter(s => profile.coreSkills.includes(s.name));
  const expected = methods.flatMap(s => s.publicFiles.map(f => `.agents/${s.path}/${f}`));
  const common = specialists.length + expected.length + 1;
  assert.deepEqual([cx.size, ag.size, cc.size], [common, common + 1, common]);
  assert.deepEqual([...cx].filter(x => ag.has(x)).sort(), [...expected, 'AGENTS.md'].sort());
  assert.ok([...cc].every(p => p.startsWith('.claude/')));
  for (const f of bundle.files) {
    const bytes = fs.readFileSync(path.join(first, f.source));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), f.sha256);
    assert.deepEqual(bytes, fs.readFileSync(path.join(second, f.source)));
    assert.doesNotMatch(f.source, /(^|\/)\.|AGENTS\.md|CLAUDE\.md|\.mjs$/);
    if (f.source.startsWith('skills/')) {
      assert.deepEqual(bytes, fs.readFileSync(path.join(root, f.source)));
    }
  }
});

test('two Codex specialists, six Markdown roles, one scoped lead and no nested delegation', t => {
  const dir = path.join(fresh(t), 'preview');
  build(dir);
  const entry = read(dir, 'entry.md');
  const lead = 'squad-godot-producer';
  assert.match(entry, /仅当用户明确.*根会话/);
  assert.match(entry, /同一问题两轮/);
  assert.match(entry, /未确认停止.*不接写权/);
  assert.match(entry, /岗位未加载.*不得让通用代理/);
  assert.doesNotMatch(entry, /CASE\.md|squad-orchestration|godot-ui-techart|references\//);
  assert.ok(!fs.existsSync(path.join(dir, 'codex', lead + '.toml')));
  for (const name of [lead, 'squad-godot-ui', 'squad-godot-qa']) {
    const [, claude, body] = read(dir, `claude/${name}.md`).split('---\n');
    const [, ag, other] = read(dir, `antigravity/${name}.md`).split('---\n');
    assert.equal(body, other);
    assert.ok(ag.startsWith(`name: ${name}\n`) && claude.startsWith(`name: ${name}\n`));
    assert.match(ag, /commandExecutionPolicy: "off"/);
    assert.doesNotMatch(body, /CASE\.md|母 Item|Worker|godot-ui-techart|references\//);
    if (name === lead) {
      assert.ok(entry.includes(body));
      assert.match(claude, /^tools: Agent\(squad-godot-ui, squad-godot-qa\), Read, SendMessage$/m);
      assert.match(ag, /mainAgent: true\nsubagent: false\ntools: \[read_file, invoke_subagent, send_message\]/);
    } else {
      assert.ok(entry.includes(name));
      assert.match(claude, /^tools: Read, Skill$/m);
      assert.match(ag, /mainAgent: false\nsubagent: true\ntools: \[read_file, send_message\]/);
      const toml = read(dir, `codex/${name}.toml`);
      const [top, features] = toml.split('[features]\n');
      assert.ok(top.startsWith(`name = "${name}"\n`));
      assert.equal(JSON.parse(top.match(/^developer_instructions = (.+)$/m)[1]), body.trim());
      assert.match(body, /已授权的只读工具/);
      assert.match(body, /禁止写入、运行工程或测试/);
      assert.doesNotMatch(body, /不执行命令/);
      assert.match(features, /request_permissions_tool = false/);
      assert.doesNotMatch(toml, /sandbox_mode|approval_policy|mcp_servers/);
    }
  }
});

test('build refuses an existing output or a directory inside the source tree', t => {
  const dir = fresh(t);
  const unknown = path.join(dir, 'unknown');
  assert.throws(() => build(unknown, 'unregistered'), /Unknown team profile/);
  assert.ok(!fs.existsSync(unknown));
  fs.writeFileSync(path.join(dir, 'entry.md'), 'local');
  assert.throws(() => build(dir), { code: 'EEXIST' });
  assert.equal(read(dir, 'entry.md'), 'local');
  assert.throws(() => build(path.join(root, 'scripts')), /outside the source/);
});

test('the two teams share receipt and pause rules without leaking roles or granting a new sandbox', t => {
  const dir = fresh(t);
  const rules = read(root, 'COORDINATION.md').trim();
  assert.match(rules, /派单不指定技能名或附件路径/);
  assert.match(rules, /缺段.*不签收/);
  assert.match(rules, /未确认停止.*不接写权/);
  for (const [profile, lead] of [['engineering', 'squad-coordinator'], ['godot-review', 'squad-godot-producer']]) {
    const output = path.join(dir, profile);
    build(output, profile);
    const entry = read(output, 'entry.md');
    assert.equal(entry.split(rules).length, 2);
    for (const host of ['claude', 'antigravity']) {
      assert.equal(read(output, `${host}/${lead}.md`).split(rules).length, 2);
    }
    assert.doesNotMatch(entry, profile === 'engineering' ? /squad-godot/ : /squad-frontend/);
    for (const marker of ['begin', 'end']) assert.equal(entry.split(`<!-- agent-squad ${profile} ${marker} -->`).length, 2);
  }
});

test('engineering preserves its six original roles and grants edits only to declared writers', t => {
  const output = path.join(fresh(t), 'engineering');
  assert.equal(build(output, 'engineering').profile, 'engineering');
  const members = JSON.parse(read(root, 'squad.manifest.json')).roles.filter(r => r.squad === 'engineering');
  assert.ok(members.length >= 6);
  const entry = read(output, 'entry.md');
  const coordinator = read(output, 'claude/squad-coordinator.md');
  for (const slug of ['frontend-engineer', 'backend-engineer']) assert.ok(members.find(r => r.slug === slug)?.mayEdit);
  assert.ok(!members.find(r => r.slug === 'qa-engineer').mayEdit);
  assert.match(entry, /写入范围互不重叠/);
  for (const r of members) {
    const name = nativeName(r);
    const writer = r.mayEdit === true;
    const lead = r.kind === 'coordinator';
    const [, cc, body] = read(output, `claude/${name}.md`).split('---\n');
    const [, ag, other] = read(output, `antigravity/${name}.md`).split('---\n');
    assert.equal(body, other);
    assert.doesNotMatch(body, /本岗位专业技术 Skill|squad-orchestration|母 Item|Worker|local\.mapping/);
    assert.equal(/\b(Edit|Write)\b/.test(cc), writer);
    assert.equal(/\b(edit_file|write_file)\b/.test(ag), writer);
    assert.equal(ag.includes('invoke_subagent'), lead);
    assert.equal(cc.includes('Agent('), lead);
    assert.doesNotMatch(cc + ag, /Bash|run_command/);
    if (lead) {
      assert.ok(!fs.existsSync(path.join(output, 'codex', name + '.toml')));
      continue;
    }
    assert.ok(entry.includes(name) && coordinator.includes(name));
    const toml = read(output, `codex/${name}.toml`);
    assert.equal(JSON.parse(toml.match(/^developer_instructions = (.+)$/m)[1]), body.trim());
    assert.doesNotMatch(toml, /sandbox_mode|approval_policy/);
    assert.match(body, writer ? /仅改派单明确列出/ : /全程只读/);
  }
});

test('missing or extra skill files stop packaging before output is created', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'fixture');
  for (const p of ['squad.manifest.json', 'PROJECT.md', 'COORDINATION.md', 'workflows', 'scripts/build.mjs', 'scripts/definitions.mjs',
    ...roles.map(slug => 'roles/' + slug), 'skills/godot-ui-techart', 'skills/godot-qa']) {
    fs.cpSync(path.join(root, p), path.join(copy, p), { recursive: true });
  }
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const output = path.join(tmp, 'new');
  const protocol = path.join(copy, 'COORDINATION.md');
  fs.writeFileSync(protocol, '   \n');
  assert.throws(() => fixture.build(output), /Empty source/);
  fs.copyFileSync(path.join(root, 'COORDINATION.md'), protocol);
  const extra = path.join(copy, 'skills/godot-qa/private.md');
  fs.writeFileSync(extra, 'local');
  assert.throws(() => fixture.build(output), /public file list/);
  fs.unlinkSync(extra);
  fs.unlinkSync(path.join(copy, 'skills/godot-qa/references/qa-acceptance-template.md'));
  assert.throws(() => fixture.build(output), /public file list/);
  assert.ok(!fs.existsSync(output));
});

test('a third team, its editor, an additional attachment and an arbitrary heading require data only', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'source');
  const write = (name, data) => {
    const dest = path.join(copy, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  for (const f of ['scripts/build.mjs', 'scripts/definitions.mjs', 'COORDINATION.md', 'PROJECT.md']) write(f, read(root, f));
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const m = {
    schemaVersion: 3, version: '3.0.0', defaultProfile: 'manual',
    squads: [], roles: [], skills: [], profiles: [],
  };
  m.squads.push({ id: 'docs', name: '文档', coordinator: 'chief' });
  for (const slug of ['chief', 'author', 'reader']) {
    m.roles.push({
      slug, squad: 'docs', kind: slug === 'chief' ? 'coordinator' : 'specialist',
      defaultName: slug, purpose: `职责 ${slug}`, path: `roles/${slug}`, mayEdit: slug === 'author',
    });
    write(`roles/${slug}/SOUL.md`, `## 任意标题\n${slug} task\n## 收件\n${slug} result`);
  }
  const profile = { id: 'manual', squad: 'docs', when: '文档小队工作', mode: 'delivery',
    workflow: 'workflows/docs.md', coreSkills: ['style-guide'] };
  m.profiles.push(profile);
  write(profile.workflow, '先校对再交付。');
  m.skills.push({ name: 'style-guide', path: 'skills/style-guide', squads: ['docs'],
    publicFiles: ['SKILL.md', 'references/style.md', 'references/terms.md'] });
  write('skills/style-guide/SKILL.md', '---\nname: style-guide\ndescription: 校对术语\n---\n[规范](references/style.md)');
  write('skills/style-guide/references/style.md', '[术语](terms.md)');
  write('skills/style-guide/references/terms.md', 'terms');
  function run(tag) {
    write('squad.manifest.json', JSON.stringify(m));
    const dst = path.join(tmp, tag);
    fixture.build(dst, profile.id);
    return dst;
  }
  const dir = run('delivery');
  fixture.buildPortable(path.join(tmp, 'portable'));
  assert.match(read(tmp, 'portable/teams/manual.md'), /author result/);
  assert.doesNotMatch(read(tmp, 'portable/teams/manual.md'), /undefined/);
  profile.id = 'x'.repeat(59);
  assert.throws(() => run('long-name'), /Skill name too long/);
  for (const length of [57, 58]) {
    profile.id = m.defaultProfile = 'x'.repeat(length);
    run(`valid-${length}`);
  }
  profile.id = m.defaultProfile = 'manual';
  assert.match(read(dir, 'claude/squad-chief.md'), /Agent\(squad-author, squad-reader\)/);
  assert.match(read(dir, 'claude/squad-author.md'), /Edit, Write/);
  assert.match(read(dir, 'antigravity/squad-author.md'), /edit_file/);
  assert.doesNotMatch(read(dir, 'claude/squad-reader.md'), /Edit, Write/);
  assert.match(read(dir, 'codex/squad-author.toml'), /author result/);
  assert.equal(read(dir, 'skills/style-guide/references/terms.md'), 'terms');
  assert.doesNotMatch(read(dir, 'entry.md'), /Godot|研发总控|squad-coordinator/);

  profile.mode = 'plan';
  const readonly = run('plan');
  assert.doesNotMatch(read(readonly, 'claude/squad-author.md'), /Edit|Write/);
  assert.doesNotMatch(read(readonly, 'antigravity/squad-author.md'), /edit_file|write_file/);
  assert.match(read(readonly, 'codex/squad-author.toml'), /全程只读/);
  profile.specialists = ['frontend-engineer'];
  assert.throws(() => run('wrong-team'), /Unknown specialist/);
  profile.specialists = ['author', 'author'];
  assert.throws(() => run('duplicate'), /duplicate specialist/);
  delete profile.specialists;
  profile.coreSkills = ['godot-qa'];
  assert.throws(() => run('foreign-skill'), /Invalid core skill/);
  profile.coreSkills = ['style-guide'];
  profile.workflow = '../private.md';
  assert.throws(() => run('escape'), /workflows/);
  profile.workflow = 'workflows/docs.md';
  m.roles.at(-1).mayEdit = 'false';
  assert.throws(() => run('unsafe'), /Invalid mayEdit/);
  m.roles.at(-1).mayEdit = false;
  write('skills/style-guide/references/style.md', '[missing](unknown.md)');
  assert.throws(() => run('missing'), /Missing link target/);
  assert.ok(!fs.existsSync(path.join(tmp, 'missing')));
  write('skills/style-guide/references/style.md', 'Checklist link accidentally dropped.');
  assert.throws(() => run('orphan'), /Unlinked reference/);
});

test('skill headers reject empty or malformed YAML and instructions', () => {
  const check = (description, body = 'Do this') =>
    checkSkillHeader(`---\nname: demo\ndescription: ${description}\n---\n${body}`, 'demo');
  for (const value of ['', ' ', '""', 'CI: run tests', '[bad', 'null', 'a'.repeat(1025)]) {
    assert.throws(() => check(value));
  }
  assert.throws(() => check('Good', '  '));
  check('"CI: run tests"');
  check('文'.repeat(1024));
});

test('portable teams preserve duties and constraints without native configuration', t => {
  const output = path.join(fresh(t), 'portable');
  buildPortable(output);
  const m = loadManifest();
  assert.deepEqual(fs.readdirSync(output).sort(), ['IMPORT.md', 'skills', 'teams']);
  for (const profile of m.profiles) {
    const file = `teams/${profile.id}.md`;
    assert.ok(read(output, 'IMPORT.md').includes(file));
    const text = read(output, file);
    assert.match(text, /单会话自检不能算独立复核/);
    assert.doesNotMatch(text, /squad-orchestration|Worker|母 Item|\.codex|\.claude|\.gemini/);
    assert.ok(text.includes(read(root, profile.workflow).trim()));
    const { lead, specialists } = selectTeam(m, profile.id);
    for (const role of [lead, ...specialists]) {
      assert.ok(text.includes(read(root, role.path + '/SOUL.md').trim()));
      if (role.implementation) assert.equal(text.includes(read(root, role.path + '/implementation.md').trim()), profile.mode === 'delivery');
    }
    if (profile.mode === 'plan') assert.match(text, /只做方案。禁止写入/);
    for (const name of profile.coreSkills ?? []) {
      assert.ok(text.includes(`../skills/${name}/SKILL.md`));
      for (const rel of m.skills.find(s => s.name === name).publicFiles) {
        assert.equal(read(output, `skills/${name}/${rel}`), read(root, `skills/${name}/${rel}`));
      }
    }
  }
});
