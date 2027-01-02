import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
    const rendered = read(orca, `roles/${role.slug}/SOUL.md`);
    assert.ok(rendered.includes(read(root, file).trim()));
    if (role.implementation) assert.ok(rendered.includes(read(root, `${role.path}/implementation.md`).trim()));
    const json = JSON.parse(read(orca, `roles/${role.slug}/role.json`));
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
    const guide = read(dst, 'IMPORT.md');
    for (const { source } of JSON.parse(read(dst, 'bundle.json')).files) {
      if (source.includes('/scripts/') || source.endsWith('.mjs')) assert.ok(guide.includes(source));
    }
    assert.ok(entry.includes(read(root, p.workflow).trim()));
    assert.match(entry, /begin -->\n[^\n]+其他任务和受委派岗位不适用本段/);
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

test('Orca leads get their own routing table first and specialists never delegate', t => {
  const dir = path.join(fresh(t), 'orca');
  buildOrcaPreview(dir);
  const m = loadManifest();
  const soul = r => read(dir, `roles/${r.slug}/SOUL.md`);
  for (const id of ['desktop', 'web', 'godot']) {
    const { lead, specialists } = selectTeam(m, id);
    const leadText = soul(lead);
    const routing = leadText.split('- **职责**')[0];
    assert.match(routing, /覆写 Orca 默认 Worker/);
    assert.match(routing, /最多 2 个文件.*跨模块设计/);
    assert.match(routing, /多批次.*你来修.*禁止拆小直做/);
    assert.match(routing, /references\/orca\.md/);
    assert.match(routing, /preflight --target-bot/);
    assert.match(routing, /常规独立代码审查、测试和同版验收优先派/);
    assert.match(routing, /执行者：bot:/);
    const rows = routing.split('\n').filter(line => line.startsWith('| '));
    assert.deepEqual(rows[0].split(' | ').map(cell => cell.replace(/^\| | \|$/g, '')),
      specialists.map(s => 'bot:' + s.defaultName));
    assert.ok(rows[2].includes(specialists.map(s => s.purpose).join(' | ')));
    assert.doesNotMatch(leadText, /由未参与设计或实施的架构师独立审查/);
    for (const role of specialists) {
      const body = soul(role);
      assert.match(body, /不转派给 Worker、其他 Bot 或子代理/);
      assert.match(body, role.mayEdit ? /修改指定文件、执行自测/ : /全程只读/);
      assert.doesNotMatch(body, /preflight --target-bot|--target-worker/);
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
  assert.ok(read(first, 'IMPORT.md').startsWith(read(root, 'PROJECT.md')));
  assert.equal(new Set(bundle.files.map(f => f.target)).size, bundle.files.length);
  const forClient = client => new Set(bundle.files.filter(f => f.clients.includes(client)).map(f => f.target));
  const cx = forClient('codex');
  const ag = forClient('antigravity');
  const cc = forClient('claude');
  const m = loadManifest();
  assert.equal(bundle.sourceVersion, m.version);
  assert.equal(bundle.status, m.version.includes('-') ? 'preview' : 'stable');
  const { profile, specialists } = selectTeam(m, bundle.profile);
  const methods = m.skills.filter(s => profile.coreSkills.includes(s.name));
  const expected = methods.flatMap(s => s.publicFiles.map(f => `.agents/skills/${s.name}/${f}`));
  const common = specialists.length + expected.length + 1;
  assert.deepEqual([cx.size, ag.size, cc.size], [common, common + 1, common]);
  assert.deepEqual([...cx].filter(x => ag.has(x)).sort(), [...expected, 'AGENTS.md'].sort());
  assert.ok([...cc].every(p => p.startsWith('.claude/')));
  for (const f of bundle.files) {
    const bytes = fs.readFileSync(path.join(first, f.source));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), f.sha256);
    assert.deepEqual(bytes, fs.readFileSync(path.join(second, f.source)));
    assert.doesNotMatch(f.source, /(^|\/)\.|AGENTS\.md|CLAUDE\.md/);
    if (f.source.startsWith('skills/')) {
      const [, name, ...rel] = f.source.split('/');
      const skill = methods.find(s => s.name === name);
      assert.deepEqual(bytes, fs.readFileSync(path.join(root, skill.path, ...rel)));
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
  assert.match(entry, /未确认停止.*不移交写入权限/);
  assert.match(entry, /岗位未加载.*不得让通用代理/);
  assert.doesNotMatch(entry, /CASE\.md|squad-orchestration|godot-ui-techart|references\//);
  assert.ok(!fs.existsSync(path.join(dir, 'codex', lead + '.toml')));
  for (const name of [lead, 'squad-godot-ui', 'squad-godot-qa']) {
    const [, claude, body] = read(dir, `claude/${name}.md`).split('---\n');
    const [, ag, other] = read(dir, `antigravity/${name}.md`).split('---\n');
    assert.equal(body, other);
    assert.ok(ag.startsWith(`name: ${name === lead ? 'Kojima' : name}\n`));
    assert.ok(claude.startsWith(`name: ${name}\n`));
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

test('project teams share receipt and pause rules without leaking roles or granting a new sandbox', t => {
  const dir = fresh(t);
  const rules = read(root, 'COORDINATION.md').trim();
  assert.match(rules, /协调器不指定技能名或附件路径/);
  assert.match(rules, /缺段.*不签收/);
  assert.match(rules, /未确认停止.*不移交写入权限/);
  const m = loadManifest();
  for (const { id: profile } of m.profiles) {
    const { lead: role, specialists } = selectTeam(m, profile);
    const lead = nativeName(role);
    const output = path.join(dir, profile);
    build(output, profile);
    const entry = read(output, 'entry.md');
    assert.equal(entry.split(rules).length, 2);
    for (const host of ['claude', 'antigravity']) {
      assert.equal(read(output, `${host}/${lead}.md`).split(rules).length, 2);
    }
    const names = new Set(entry.match(/\bsquad-[a-z0-9-]+\b/g));
    assert.deepEqual(m.roles.map(nativeName).filter(name => names.has(name)).sort(),
      specialists.map(nativeName).sort(), profile);
    for (const marker of ['begin', 'end']) assert.equal(entry.split(`<!-- agent-squad ${profile} ${marker} -->`).length, 2);
  }
});

test('project leads keep their IDs and paths, with the right name on each client', t => {
  const tmp = fresh(t);
  for (const [id, key, name] of [['web', 'squad-coordinator', 'Tony'],
    ['godot', 'squad-godot-producer', 'Kojima'], ['godot-review', 'squad-godot-producer', 'Kojima'],
    ['desktop', 'squad-desktop-lead', 'Ada'], ['desktop-review', 'squad-desktop-lead', 'Ada']]) {
    const dir = path.join(tmp, id);
    assert.equal(build(dir, id).coordinator, key);
    assert.ok(read(dir, 'entry.md').includes(name));
    assert.ok(read(dir, `antigravity/${key}.md`).startsWith(`---\nname: ${name}\n`));
    assert.ok(read(dir, `claude/${key}.md`).startsWith(`---\nname: ${key}\n`));
    assert.ok(!fs.existsSync(path.join(dir, `codex/${key}.toml`)));
  }
});

test('Web Team preserves its six original roles and grants edits only to declared writers', t => {
  const output = path.join(fresh(t), 'web');
  const bundle = build(output, 'web');
  assert.equal(bundle.profile, 'web');
  assert.equal(bundle.team, 'Web Team');
  const members = loadManifest('web').roles;
  assert.ok(members.length >= 6);
  const entry = read(output, 'entry.md');
  const coordinator = read(output, 'claude/squad-coordinator.md');
  for (const slug of ['frontend-engineer', 'backend-engineer']) assert.ok(members.find(r => r.slug === slug)?.mayEdit);
  assert.ok(!members.find(r => r.slug === 'qa-engineer').mayEdit);
  const workflow = read(root, 'squads/web/workflows/web.md').trim();
  assert.ok(workflow && coordinator.includes(workflow) && entry.includes(workflow));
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
    assert.match(body, writer ? /仅可修改委派任务明确列出/ : /全程只读/);
  }
});

test('project, portable, Orca preview and offline mappings work with no rule sources', async t => {
  const tmp = fs.realpathSync(fresh(t));
  const copy = path.join(tmp, 'fixture');
  for (const name of ['scripts', 'squad.manifest.json', 'skills', 'squads', 'COORDINATION.md', 'PROJECT.md']) {
    fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
  }
  assert.ok(!fs.existsSync(path.join(copy, 'rules')));
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const project = fixture.build(path.join(tmp, 'project'), 'web');
  assert.ok(!('optionalRules' in project));
  fixture.buildPortable(path.join(tmp, 'portable'));
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'portable')).sort(), ['IMPORT.md', 'skills', 'teams']);
  fixture.buildOrcaPreview(path.join(tmp, 'preview'));
  const { loadManifest } = await import(pathToFileURL(path.join(copy, 'scripts/definitions.mjs')));
  const { collectPairs } = await import(pathToFileURL(path.join(copy, 'scripts/sync.mjs')));
  const pairs = collectPairs(loadManifest(), {
    botsRoot: path.join(tmp, 'bots'), roles: { coordinator: { dir: 'lead' } }, skills: [],
  });
  const soul = pairs.find(p => p.repoPath === path.join(copy, 'squads/web/roles/coordinator/SOUL.md'));
  assert.equal(soul.expectedBytes.toString(), read(tmp, 'preview/roles/coordinator/SOUL.md'));
});

test('missing or extra skill files stop packaging before output is created', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'fixture');
  for (const p of ['squad.manifest.json', 'skills', 'PROJECT.md', 'COORDINATION.md', 'scripts/build.mjs', 'scripts/definitions.mjs',
    'squads/godot']) {
    fs.cpSync(path.join(root, p), path.join(copy, p), { recursive: true });
  }
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const output = path.join(tmp, 'new');
  const protocol = path.join(copy, 'COORDINATION.md');
  fs.writeFileSync(protocol, '   \n');
  assert.throws(() => fixture.build(output), /Empty source/);
  fs.copyFileSync(path.join(root, 'COORDINATION.md'), protocol);
  const extra = path.join(copy, 'squads/godot/skills/godot-qa/private.md');
  fs.writeFileSync(extra, 'local');
  assert.throws(() => fixture.build(output), /public file list/);
  fs.unlinkSync(extra);
  fs.unlinkSync(path.join(copy, 'squads/godot/skills/godot-qa/references/qa-acceptance-template.md'));
  assert.throws(() => fixture.build(output), /public file list/);
  assert.ok(!fs.existsSync(output));
});

test('public methods work without Orca and cannot link to private attachments', async t => {
  const dir = fresh(t);
  const copy = path.join(dir, 'source');
  for (const file of ['scripts', 'squad.manifest.json', 'skills', 'squads/web', 'COORDINATION.md', 'PROJECT.md']) {
    fs.cpSync(path.join(root, file), path.join(copy, file), { recursive: true });
  }
  const defs = await import(pathToFileURL(path.join(copy, 'scripts/definitions.mjs')));
  const sk = defs.loadManifest().skills.find(s => s.name === 'squad-orchestration');
  const entry = path.join(copy, sk.path, 'SKILL.md');
  const src = fs.readFileSync(entry);
  fs.appendFileSync(entry, '\n[host](references/orca.md)\n');
  for (const orca of [true, false]) {
    assert.throws(() => defs.skillFiles(sk, { orca }), /Missing link target/);
  }
  fs.writeFileSync(entry, src);
  for (const file of sk.orcaFiles) fs.unlinkSync(path.join(copy, sk.path, file));
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  fixture.buildPortable(path.join(dir, 'portable'));
  fixture.build(path.join(dir, 'web'), 'web');
  assert.throws(() => defs.skillFiles(sk, { orca: true }), /public file list/);
});

test('embedded jobs and workflows cannot keep source-relative paths, even to an existing file', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'source');
  for (const f of ['scripts', 'COORDINATION.md', 'PROJECT.md', 'PERSONAL.md', 'rules', 'squad.manifest.json', 'skills', 'squads']) {
    fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true });
  }
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const out = path.join(tmp, 'out');
  for (const [relative, link] of [
    ['workflows/web.md', '[清单](../../godot/skills/godot-qa/SKILL.md)'],
    ['workflows/web.md', '[验收清单 [QA]](../../godot/skills/godot-qa/SKILL.md)'],
    ['workflows/web.md', '> 参考 [清单][review]\n>\n> [review]: ../../godot/skills/godot-qa/SKILL.md'],
    ['roles/architect/SOUL.md', '[技术\n方案](../../workflows/web.md)'],
    ['roles/architect/SOUL.md', '[本队](../../workflows/web.md)'],
    ['roles/architect/SOUL.md', '[清单][ref]\n[ref]: <../../workflows/web.md>'],
    ['roles/coordinator/SOUL.md', '![图](./image.png)'],
  ]) {
    const file = path.join(copy, 'squads/web', relative);
    const original = fs.readFileSync(file, 'utf8');
    fs.appendFileSync(file, '\n' + link + '\n');
    for (const render of [fixture.buildPersonal, fixture.buildPortable, fixture.buildOrcaPreview,
      (dest, id) => fixture.build(dest, 'web', id)]) {
      assert.throws(() => render(out, 'web'), e => e.message.includes(relative) && e.message.includes('local link'));
      assert.ok(!fs.existsSync(out));
    }
    fs.writeFileSync(file, original);
  }
  fs.appendFileSync(path.join(copy, 'COORDINATION.md'), '\n[外部说明](https://example.com/intro) [索引](#review)\n');
  fs.appendFileSync(path.join(copy, 'COORDINATION.md'), '> [外部说明][web]\n>\n> [web]:\n> https://example.com/intro\n');
  fixture.buildPortable(out, 'web');
});

test('a third team, its editor, an additional attachment and an arbitrary heading require data only', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'source');
  const write = (name, data) => {
    const dest = path.join(copy, 'squads/docs', name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  for (const f of ['scripts/build.mjs', 'scripts/definitions.mjs', 'COORDINATION.md', 'PROJECT.md',
    'squad.manifest.json', 'skills', 'squads/web', 'squads/godot']) fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true });
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const m = {
    name: '文档', coordinator: 'chief', roles: [], skills: [], profiles: [],
  };
  for (const slug of ['chief', 'author', 'reader']) {
    m.roles.push({
      slug, kind: slug === 'chief' ? 'coordinator' : 'specialist',
      defaultName: slug, purpose: `职责 ${slug}`, mayEdit: slug === 'author',
    });
    write(`roles/${slug}/SOUL.md`, `## 任意标题\n${slug} task\n## 收件\n${slug} result`);
  }
  const profile = { id: 'manual', when: '文档小队工作', mode: 'delivery',
    workflow: 'workflows/docs.md', coreSkills: ['style-guide'] };
  m.profiles.push(profile);
  write(profile.workflow, '先校对再交付。');
  m.skills.push({ name: 'style-guide',
    publicFiles: ['SKILL.md', 'references/style.md', 'references/terms.md'] });
  write('skills/style-guide/SKILL.md', '---\nname: style-guide\ndescription: 校对术语\n---\n[规范](references/style.md)');
  write('skills/style-guide/references/style.md', '[术语](terms.md "复核")');
  write('skills/style-guide/references/terms.md', 'terms');
  function run(tag) {
    write('squad.json', JSON.stringify(m));
    const dst = path.join(tmp, tag);
    fixture.build(dst, profile.id);
    return dst;
  }
  const dir = run('delivery');
  assert.throws(() => fixture.buildOrcaPreview(path.join(tmp, 'no-orca'), 'docs'), /Orca adapter/);
  fixture.buildPortable(path.join(tmp, 'portable'));
  assert.match(read(tmp, 'portable/teams/manual.md'), /author result/);
  assert.doesNotMatch(read(tmp, 'portable/teams/manual.md'), /undefined/);
  profile.id = 'x'.repeat(59);
  assert.throws(() => run('long-name'), /Skill name too long/);
  for (const length of [57, 58]) {
    profile.id = 'x'.repeat(length);
    run(`valid-${length}`);
  }
  profile.id = 'manual';
  assert.match(read(dir, 'claude/squad-docs-chief.md'), /Agent\(squad-docs-author, squad-docs-reader\)/);
  assert.match(read(dir, 'claude/squad-docs-author.md'), /Edit, Write/);
  assert.match(read(dir, 'antigravity/squad-docs-author.md'), /edit_file/);
  assert.doesNotMatch(read(dir, 'claude/squad-docs-reader.md'), /Edit, Write/);
  assert.match(read(dir, 'codex/squad-docs-author.toml'), /author result/);
  assert.equal(read(dir, 'skills/style-guide/references/terms.md'), 'terms');
  assert.doesNotMatch(read(dir, 'entry.md'), /Godot|研发总控|squad-coordinator/);

  profile.mode = 'plan';
  const readonly = run('plan');
  assert.doesNotMatch(read(readonly, 'claude/squad-docs-author.md'), /Edit|Write/);
  assert.doesNotMatch(read(readonly, 'antigravity/squad-docs-author.md'), /edit_file|write_file/);
  assert.match(read(readonly, 'codex/squad-docs-author.toml'), /全程只读/);
  profile.specialists = ['frontend-engineer'];
  assert.throws(() => run('wrong-team'), /Unknown specialist/);
  profile.specialists = ['author', 'author'];
  assert.throws(() => run('duplicate'), /duplicate specialist/);
  delete profile.specialists;
  profile.coreSkills = ['godot-qa'];
  assert.throws(() => run('foreign-skill'), /Invalid core skill/);
  profile.coreSkills = ['style-guide'];
  m.sharedSkills = ['godot-qa'];
  assert.throws(() => run('foreign-share'), /Unknown shared skill/);
  m.sharedSkills = ['agent-squad-maintenance'];
  assert.throws(() => run('maintenance'), /Unknown shared skill/);
  m.sharedSkills = ['knowledge-retrospective'];
  m.roles[0].recommendedSkills = ['knowledge-retrospective'];
  run('opt-in');
  m.roles[0].recommendedSkills = ['godot-qa'];
  assert.throws(() => run('foreign-recommendation'), /Unknown recommendation/);
  delete m.roles[0].recommendedSkills;
  profile.workflow = '../private.md';
  assert.throws(() => run('escape'), /workflows/);
  profile.workflow = 'workflows/docs.md';
  m.roles.at(-1).mayEdit = 'false';
  assert.throws(() => run('unsafe'), /Invalid mayEdit/);
  m.roles.at(-1).mayEdit = false;
  write('skills/style-guide/references/style.md', '[missing](unknown.md)');
  assert.throws(() => run('missing'), /Missing link target/);
  assert.ok(!fs.existsSync(path.join(tmp, 'missing')));
  write('skills/style-guide/references/style.md', '[terms][ref]\n[ref]: ../../other/terms.md');
  assert.throws(() => run('foreign-reference'), /Missing link target/);
  write('skills/style-guide/references/style.md', '> > [terms][ref]\n> >\n> > [ref]: <../../other/terms.md>');
  assert.throws(() => run('quoted-foreign-reference'), /Missing link target/);
  write('skills/style-guide/references/style.md', 'Checklist link accidentally dropped.');
  assert.throws(() => run('orphan'), /Unlinked reference/);
});

test('a scoped build ignores broken siblings and rejects cross-squad paths and links', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'fixture');
  for (const name of ['scripts', 'squad.manifest.json', 'skills', 'squads/web', 'squads/godot', 'COORDINATION.md', 'PROJECT.md', 'PERSONAL.md', 'rules']) {
    fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
  }
  const script = path.join(copy, 'scripts/build.mjs');
  const fixture = await import(pathToFileURL(script));
  const combined = fixture.buildPersonal(path.join(tmp, 'both')).files;
  const expected = combined.filter(f => f.profiles.includes('web')).map(f => ({ ...f, profiles: ['web'] }));
  const byPath = (a, b) => a.target.localeCompare(b.target);
  fs.writeFileSync(path.join(copy, 'squads/godot/squad.json'), '{');
  const output = path.join(tmp, 'only');
  execFileSync(process.execPath, [script, output, '--personal', '--squad', 'web']);
  assert.deepEqual(JSON.parse(read(output, 'bundle.json')).files.sort(byPath), expected.sort(byPath));
  fixture.buildPortable(path.join(tmp, 'docs'), 'web');
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'docs/teams')), ['web.md']);
  assert.equal(fixture.build(path.join(tmp, 'project'), 'web', 'web').profile, 'web');
  const bad = path.join(tmp, 'bad');
  assert.throws(() => fixture.buildPersonal(bad), SyntaxError);
  assert.throws(() => fixture.buildPersonal(bad, '../web'), /Invalid squad/);
  assert.throws(() => fixture.build(bad, 'godot-review', 'web'), /Unknown team profile/);
  const soul = path.join(copy, 'squads/web/roles/coordinator/SOUL.md');
  fs.unlinkSync(soul);
  fs.symlinkSync(path.join(copy, 'squads/godot/roles/godot-producer/SOUL.md'), soul);
  assert.throws(() => fixture.buildPersonal(bad, 'web'), /regular repository file/);
  assert.ok(!fs.existsSync(bad));
});

test('identical local role names never change another roster or hijack Orca mappings', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'fixture');
  for (const file of ['scripts', 'squad.manifest.json', 'skills', 'squads/web', 'COORDINATION.md', 'PERSONAL.md', 'rules']) {
    fs.cpSync(path.join(root, file), path.join(copy, file), { recursive: true });
  }
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const defs = await import(pathToFileURL(path.join(copy, 'scripts/definitions.mjs')));
  const { collectPairs: pairs } = await import(pathToFileURL(path.join(copy, 'scripts/sync.mjs')));
  const baseline = fixture.buildPersonal(path.join(tmp, 'before'));
  const dir = path.join(copy, 'squads/docs');
  fs.cpSync(path.join(copy, 'squads/web'), dir, { recursive: true });
  const team = JSON.parse(read(dir, 'squad.json'));
  delete team.orcaProfile;
  // This fixture shares local role names only, never the original team's methods.
  delete team.skills;
  for (const role of team.roles) delete role.recommendedSkills;
  delete team.profiles[0].coreSkills;
  team.profiles[0].id = 'docs';
  team.profiles[0].when = '文档小队工作';
  const write = () => fs.writeFileSync(path.join(dir, 'squad.json'), JSON.stringify(team));
  write();
  const bad = path.join(tmp, 'bad');
  assert.throws(() => fixture.buildPersonal(bad), /duplicate native role name/);
  for (const r of team.roles) delete r.nativeName;
  const copyLead = team.roles.find(r => r.kind === 'coordinator');
  copyLead.callName = 'tony';
  write();
  assert.throws(() => fixture.buildPersonal(bad), /duplicate.*name/);
  copyLead.callName = 'bad/name';
  write();
  assert.throws(() => fixture.buildPersonal(bad), /callName/);
  delete copyLead.callName;
  write();
  const both = fixture.buildPersonal(path.join(tmp, 'after'));
  assert.deepEqual(both.files.filter(f => f.profiles.includes('web')), baseline.files);
  assert.ok(both.files.some(f => f.target === '.codex/agents/squad-docs-architect.toml'));
  const targets = pairs(defs.loadManifest(), { roles: { coordinator: { dir: 'sample' } }, skills: [] });
  assert.ok(targets.length && targets.every(p => p.repoPath.startsWith(path.join(copy, 'squads/web/'))));
  team.orcaProfile = 'docs';
  write();
  assert.throws(() => fixture.buildPersonal(bad), /duplicate Orca role/);
  delete team.orcaProfile;
  team.profiles[0].id = 'web';
  write();
  assert.throws(() => fixture.buildPersonal(bad), /duplicate profile/);
  team.profiles[0].id = 'docs';
  team.skills = [{ name: 'squad-orchestration', publicFiles: ['SKILL.md'] }];
  write();
  assert.throws(() => fixture.buildPersonal(bad), /duplicate skill/);
  assert.ok(!fs.existsSync(bad));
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

test('every native or portable profile discloses script attachments, including in a new squad', async t => {
  const tmp = fresh(t);
  const copy = path.join(tmp, 'source');
  for (const f of ['scripts', 'COORDINATION.md', 'PROJECT.md', 'PERSONAL.md', 'rules', 'squad.manifest.json', 'skills', 'squads']) {
    fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true });
  }
  const write = (file, data) => {
    const target = path.join(copy, 'squads/docs', file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  };
  write('squad.json', JSON.stringify({
    name: '文档', coordinator: 'lead',
    roles: [{ slug: 'lead', defaultName: '主编', purpose: '整理说明', kind: 'coordinator' }],
    skills: [{ name: 'docs-tools', publicFiles: ['SKILL.md', 'scripts/notes.mjs'] }],
    profiles: [{ id: 'docs', mode: 'plan', when: '文档小队工作', workflow: 'workflows/docs.md', coreSkills: ['docs-tools'] }],
  }));
  write('roles/lead/SOUL.md', '核实文档是否准确。');
  write('workflows/docs.md', '整理结果。');
  write('skills/docs-tools/SKILL.md', '---\nname: docs-tools\ndescription: Check docs\n---\nRead only.');
  write('skills/docs-tools/scripts/notes.mjs', 'throw new Error("Never execute a bundled attachment");');
  const m = JSON.parse(read(copy, 'squad.manifest.json'));
  m.version = '3.1.0-beta.1';
  fs.writeFileSync(path.join(copy, 'squad.manifest.json'), JSON.stringify(m));
  const fixture = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const project = fixture.build(path.join(tmp, 'project'), 'docs');
  const personal = fixture.buildPersonal(path.join(tmp, 'personal'));
  fixture.buildPortable(path.join(tmp, 'portable'));
  for (const b of [project, personal]) {
    assert.equal(b.status, 'preview');
    assert.equal(b.files.filter(f => f.target.endsWith('/scripts/notes.mjs')).length, 2);
  }
  for (const dir of ['project', 'personal', 'portable']) {
    const guide = read(tmp, dir + '/IMPORT.md');
    assert.match(guide, /docs-tools\/scripts\/notes\.mjs/);
    assert.match(guide, /执行.*另行授权/);
    assert.doesNotMatch(guide, /包中没有额外程序/);
  }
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
    assert.match(text, /单会话自检不能代替独立复核/);
    assert.doesNotMatch(text, /preflight|Worker|母 Item|\.codex|\.claude|\.gemini/);
    assert.ok(text.includes(read(root, profile.workflow).trim()));
    const { lead, specialists } = selectTeam(m, profile.id);
    for (const role of [lead, ...specialists]) {
      assert.ok(text.includes(read(root, role.path + '/SOUL.md').trim()));
      if (role.implementation) assert.equal(text.includes(read(root, role.path + '/implementation.md').trim()), profile.mode === 'delivery');
    }
    if (profile.mode === 'plan') assert.match(text, /只做方案。禁止写入/);
    for (const name of profile.coreSkills ?? []) {
      assert.ok(text.includes(`../skills/${name}/SKILL.md`));
      const skill = m.skills.find(s => s.name === name);
      for (const rel of skill.publicFiles) {
        assert.equal(read(output, `skills/${name}/${rel}`), read(root, `${skill.path}/${rel}`));
      }
    }
  }
});
