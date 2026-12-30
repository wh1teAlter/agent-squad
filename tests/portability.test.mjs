import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { build, buildOrcaPreview, buildPersonal, buildPortable } from '../scripts/build.mjs';
import { loadManifest, nativeName, read, selectTeam } from '../scripts/definitions.mjs';

function preview(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-delivery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('built-in roles share a readable layout without changing the format for custom teams', () => {
  // Check the labels and their order only. Review the actual decisions against task examples.
  const labels = file => Array.from(read(file).matchAll(/^- \*\*([^*\n]+)\*\*[ \t]+\S/gm), m => m[1]);
  for (const squad of ['engineering', 'godot', 'desktop']) {
    for (const role of loadManifest(squad).roles) {
      const file = role.path + '/SOUL.md';
      assert.deepEqual(labels(file), ['职责', '判断', '边界', '交付'], file);
      if (!role.implementation) continue;
      const supplement = role.path + '/implementation.md';
      assert.deepEqual(labels(supplement), role.mayEdit ? ['实施', '验证'] : ['验收', '结论'], supplement);
    }
  }
});

test('Godot delivery and review have distinct roles, skills and tool permissions', t => {
  const dir = preview(t);
  const m = loadManifest('godot');
  const full = selectTeam(m, 'godot');
  const review = selectTeam(m, 'godot-review');
  assert.equal(full.profile.mode, 'delivery');
  assert.equal(nativeName(full.lead), 'squad-godot-producer');
  assert.deepEqual(full.specialists.map(nativeName).sort(), [
    'squad-godot-engine-architect', 'squad-godot-game-designer', 'squad-godot-gameplay-engineer',
    'squad-godot-qa', 'squad-godot-ui',
  ]);
  assert.deepEqual([...full.profile.coreSkills].sort(), ['godot-architecture', 'godot-game-design',
    'godot-gameplay', 'godot-qa', 'godot-squad-protocol', 'godot-ui-techart']);
  assert.equal(review.profile.mode, 'plan');
  assert.equal(review.profile.personal, false);
  assert.deepEqual(review.specialists.map(nativeName).sort(), ['squad-godot-qa', 'squad-godot-ui']);
  assert.deepEqual([...review.profile.coreSkills].sort(), ['godot-qa', 'godot-ui-techart']);

  checkProjectTools(dir, 'godot', [full, review], ['squad-godot-gameplay-engineer', 'squad-godot-ui']);
});

test('Desktop has one personal entry, two project modes and four authorized implementation roles', t => {
  const dir = preview(t);
  const m = loadManifest('desktop');
  const full = selectTeam(m, 'desktop');
  const review = selectTeam(m, 'desktop-review');
  assert.equal(full.profile.mode, 'delivery');
  assert.equal(review.profile.mode, 'plan');
  assert.equal(review.profile.personal, false);
  assert.equal(full.team.orcaProfile, 'desktop');
  assert.equal(full.lead.defaultName, 'Ada');
  assert.equal(full.lead.callName, 'Ada');
  const writers = ['automation', 'graphics', 'interaction', 'runtime'].map(s => 'squad-desktop-' + s);
  for (const { profile, lead, specialists } of [full, review]) {
    assert.equal(nativeName(lead), 'squad-desktop-lead');
    assert.deepEqual(specialists.map(nativeName).sort(), [...writers, 'squad-desktop-verification']);
    assert.deepEqual(specialists.filter(r => r.implementation).map(nativeName).sort(), writers);
    assert.deepEqual(profile.coreSkills ?? [], []);
  }
  const personal = buildPersonal(path.join(dir, 'personal'), 'desktop');
  assert.deepEqual(personal.profiles.map(p => p.name), ['squad-desktop']);
  const combined = buildPersonal(path.join(dir, 'combined'));
  assert.deepEqual(combined.files.filter(f => f.profiles.includes('desktop')), personal.files);
  checkProjectTools(dir, 'desktop', [full, review], writers);
});

function checkProjectTools(dir, squad, teams, writers) {
  buildPortable(path.join(dir, 'portable'), squad);
  for (const { profile, lead, specialists } of teams) {
    const dest = path.join(dir, profile.id);
    const { files } = build(dest, profile.id, squad);
    const header = file => fs.readFileSync(path.join(dest, file), 'utf8').split('---\n')[1];
    const tools = text => text.match(/^tools: (.+)$/m)?.[1];
    for (const role of [lead, ...specialists]) {
      const name = nativeName(role);
      const writer = profile.mode === 'delivery' && writers.includes(name);
      const cc = header(`claude/${name}.md`);
      const ag = header(`antigravity/${name}.md`);
      assert.ok(ag.includes('commandExecutionPolicy: "off"'), name);
      if (role === lead) {
        assert.equal(tools(cc), `Agent(${specialists.map(nativeName).join(', ')}), Read, SendMessage`);
        assert.equal(tools(ag), '[read_file, invoke_subagent, send_message]');
        continue;
      }
      const cx = fs.readFileSync(path.join(dest, 'codex', name + '.toml'), 'utf8');
      assert.doesNotMatch(cx, /^(sandbox_mode|approval_policy|\[?mcp_servers)\b/m, name);
      assert.equal(tools(cc), writer ? 'Read, Skill, Edit, Write' : 'Read, Skill', name);
      assert.equal(tools(ag), writer ? '[read_file, send_message, edit_file, write_file]' : '[read_file, send_message]', name);
    }
    for (const { source } of files) {
      if (!source.startsWith('skills/')) continue;
      assert.deepEqual(fs.readFileSync(path.join(dest, source)),
        fs.readFileSync(path.join(dir, 'portable', source)), source);
    }
  }
}

test('the same coordination rules reach the root entries and Orca leads', t => {
  const dir = preview(t);
  const m = loadManifest();
  const rules = read('COORDINATION.md').trim();
  buildPersonal(path.join(dir, 'personal'));
  buildOrcaPreview(path.join(dir, 'orca'));
  for (const id of ['engineering', 'godot', 'desktop']) {
    const { lead } = selectTeam(m, id);
    for (const file of [`personal/payload/agents/skills/squad-${id}/SKILL.md`, `orca/roles/${lead.slug}/SOUL.md`]) {
      assert.equal(fs.readFileSync(path.join(dir, file), 'utf8').split(rules).length, 2, file);
    }
  }
});
