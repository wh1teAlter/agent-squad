import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildPersonal } from '../scripts/build.mjs';
import { ROOT, loadManifest, nativeName, selectTeam } from '../scripts/definitions.mjs';

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-personal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('personal profiles share a user layout without a project rule, settings or duplicate dispatchers', t => {
  const tmp = scratch(t);
  const dest = path.join(tmp, 'kit');
  const bundle = buildPersonal(dest);
  const m = loadManifest();
  assert.equal(bundle.scope, 'personal');
  assert.equal(bundle.sourceVersion, m.version);
  assert.equal(bundle.status, m.version.includes('-') ? 'preview' : 'stable');
  const guide = fs.readFileSync(path.join(dest, 'IMPORT.md'), 'utf8');
  assert.ok(guide.startsWith(fs.readFileSync(path.join(ROOT, 'PERSONAL.md'), 'utf8')));
  assert.deepEqual(buildPersonal(path.join(tmp, 'second')), bundle);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dest, 'bundle.json'))), bundle);
  const byTarget = new Map(bundle.files.map(f => [f.target, f]));
  assert.equal(byTarget.size, bundle.files.length);
  const read = target => fs.readFileSync(path.join(dest, byTarget.get(target).source), 'utf8');
  for (const f of bundle.files) {
    assert.match(f.target, /^\.(?:codex\/agents\/squad-[\w-]+\.toml|gemini\/config\/agents\/squad-[\w-]+\.md|claude\/agents\/squad-[\w-]+\.md|(?:agents|claude)\/skills\/[\w-]+\/.+)$/);
    assert.ok(!f.target.split('/').includes('..') && !f.target.includes('agent-squad-maintenance'));
    const body = fs.readFileSync(path.join(dest, f.source));
    if (f.source.includes('/scripts/') || f.source.endsWith('.mjs')) assert.ok(guide.includes(f.source));
    assert.equal(createHash('sha256').update(body).digest('hex'), f.sha256);
    assert.ok(!body.includes(ROOT));
  }
  for (const { id, name } of bundle.profiles) {
    const { profile, lead, specialists } = selectTeam(m, id);
    const target = `.agents/skills/${name}/SKILL.md`;
    assert.deepEqual(byTarget.get(target).clients, ['codex', 'antigravity']);
    assert.equal(read(target), read(`.claude/skills/${name}/SKILL.md`));
    assert.ok(read(target).includes(profile.when));
    assert.ok(read(target).includes(fs.readFileSync(path.join(ROOT, profile.workflow), 'utf8').trim()));
    assert.ok(!read(target).includes('<!-- agent-squad '));
    assert.ok(!byTarget.has(`.claude/agents/${nativeName(lead)}.md`));
    assert.ok(!byTarget.has(`.codex/agents/${nativeName(lead)}.toml`));
    assert.match(read(`.gemini/config/agents/${nativeName(lead)}.md`), /mainAgent: true\nsubagent: false/);
    for (const role of specialists) {
      const agent = nativeName(role);
      assert.ok(read(target).includes(agent));
      const cc = read(`.claude/agents/${agent}.md`);
      const ag = read(`.gemini/config/agents/${agent}.md`);
      const cx = read(`.codex/agents/${agent}.toml`);
      const canEdit = profile.mode === 'delivery' && role.mayEdit === true;
      assert.equal(/^tools: .*Edit/m.test(cc), canEdit);
      assert.equal(/^tools: .*edit_file/m.test(ag), canEdit);
      assert.match(cc, /~\/\.claude\/skills/);
      assert.doesNotMatch(cc, /^tools:.*\bBash\b/m);
      assert.doesNotMatch(ag, /^tools:.*\brun_command\b/m);
      assert.match(ag, /^commandExecutionPolicy: "off"$/m);
      assert.doesNotMatch(cx, /approval_policy|sandbox_mode/);
    }
    for (const sk of m.skills.filter(s => profile.coreSkills?.includes(s.name))) {
      for (const file of sk.publicFiles) {
        const rel = `skills/${sk.name}/${file}`;
        for (const base of ['.claude', '.agents']) {
          const entry = byTarget.get(`${base}/${rel}`);
          assert.ok(entry.profiles.includes(id));
          assert.deepEqual(fs.readFileSync(path.join(dest, entry.source)), fs.readFileSync(path.join(ROOT, sk.path, file)));
        }
      }
    }
  }
  assert.throws(() => buildPersonal(dest), { code: 'EEXIST' });
});

test('shared personal files have one owner list and a more permissive profile cannot win by order', async t => {
  const tmp = scratch(t);
  const copy = path.join(tmp, 'copy');
  for (const item of ['scripts/build.mjs', 'scripts/definitions.mjs', 'PERSONAL.md', 'COORDINATION.md',
    'squad.manifest.json', 'skills', 'squads/engineering']) {
    fs.cpSync(path.join(ROOT, item), path.join(copy, item), { recursive: true });
  }
  const { buildPersonal: compile } = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  const teamFile = path.join(copy, 'squads/engineering/squad.json');
  const m = JSON.parse(fs.readFileSync(teamFile));
  // The collision fixture owns both profiles. Other real scenarios may share these roles.
  const primary = m.profiles.find(p => p.id === 'engineering');
  const other = { ...primary, id: 'engineering-extra' };
  m.profiles = [primary, other];
  const write = () => fs.writeFileSync(teamFile, JSON.stringify(m));
  write();
  const bundle = compile(path.join(tmp, 'same'));
  const rows = bundle.files.filter(f => f.target === '.claude/agents/squad-frontend-engineer.md');
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].profiles, ['engineering', other.id]);
  other.mode = 'plan';
  write();
  const conflict = path.join(tmp, 'collision');
  assert.throws(() => compile(conflict), /Conflicting personal target/);
  assert.ok(!fs.existsSync(conflict));
  other.id = 'orchestration';
  write();
  assert.throws(() => compile(conflict), /Entry conflicts with skill/);
  assert.ok(!fs.existsSync(conflict));
});
