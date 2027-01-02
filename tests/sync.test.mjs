/**
 * Offline unit tests for scripts/sync.mjs (multi-squad filtering, overrides, and SOUL rendering).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadManifest, orcaRoles, orcaSoul } from '../scripts/definitions.mjs';
import {
  collectPairs,
  renderSoul,
  resolveActiveSquads,
  resolveTargetSkills,
  unrenderSoul,
} from '../scripts/sync.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = loadManifest();
const soulFor = slug => orcaSoul(MANIFEST, orcaRoles(MANIFEST).find(role => role.slug === slug));
const EXAMPLE_MAPPING = JSON.parse(fs.readFileSync(path.join(ROOT, 'local.mapping.example.json'), 'utf8'));
const SYNC_SCRIPT = path.join(ROOT, 'scripts/sync.mjs');

function roleSlugsFromPairs(pairs) {
  const out = new Set();
  for (const p of pairs) {
    const match = /^role:([^/]+)\//.exec(p.label);
    if (match) out.add(match[1]);
  }
  return [...out].sort();
}

function skillNamesFromPairs(pairs) {
  const out = new Set();
  for (const p of pairs) {
    const match = /^skill:([^/]+)\//.exec(p.label);
    if (match) out.add(match[1]);
  }
  return [...out].sort();
}

describe('scripts/sync.mjs', () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orca-squad-sync-test-')));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  function basePaths(sub = 'run') {
    const dir = path.join(tmpRoot, sub);
    return {
      botsRoot: path.join(dir, 'bots'),
      agentsSkillsRoot: path.join(dir, 'skills'),
    };
  }

  it('derives skills and roles automatically for single-squad mappings', () => {
    const webMapping = {
      ...basePaths('web'),
      roles: {
        coordinator: { dir: 'bot', name: 'Tony桑' },
        'product-manager': { dir: 'bot-2', name: '产品经理', techSkill: '' },
        architect: { dir: 'bot-3', name: '架构师', techSkill: '' },
        'frontend-engineer': { dir: 'bot-4', name: '前端工程师', techSkill: '' },
        'backend-engineer': { dir: 'bot-5', name: '后端工程师', techSkill: '' },
        'qa-engineer': { dir: 'bot-6', name: '测试工程师', techSkill: '' },
      },
    };
    assert.deepEqual([...resolveActiveSquads(MANIFEST, webMapping)], ['web']);
    assert.deepEqual(
      resolveTargetSkills(MANIFEST, webMapping).map((s) => s.name).sort(),
      ['knowledge-retrospective', 'squad-orchestration'],
    );
    const webPairs = collectPairs(MANIFEST, webMapping);
    assert.deepEqual(skillNamesFromPairs(webPairs), ['knowledge-retrospective', 'squad-orchestration']);
    assert.deepEqual(roleSlugsFromPairs(webPairs), [
      'architect',
      'backend-engineer',
      'coordinator',
      'frontend-engineer',
      'product-manager',
      'qa-engineer',
    ]);

    const godotMapping = {
      ...basePaths('godot'),
      roles: {
        'godot-producer': { dir: 'bot-7', name: 'Kojima桑' },
        'godot-game-designer': { dir: 'bot-8', name: '游戏策划' },
        'godot-engine-architect': { dir: 'bot-9', name: '引擎架构师' },
        'godot-gameplay-engineer': { dir: 'bot-10', name: '玩法系统工程师' },
        'godot-ui-techart-engineer': { dir: 'bot-11', name: '表现与界面工程师' },
        'godot-qa-engineer': { dir: 'bot-12', name: '游戏测试工程师' },
      },
    };
    assert.deepEqual([...resolveActiveSquads(MANIFEST, godotMapping)], ['godot']);
    const godotPairs = collectPairs(MANIFEST, godotMapping);
    assert.equal(skillNamesFromPairs(godotPairs).length, 8);
    assert.deepEqual(roleSlugsFromPairs(godotPairs), [
      'godot-engine-architect',
      'godot-game-designer',
      'godot-gameplay-engineer',
      'godot-producer',
      'godot-qa-engineer',
      'godot-ui-techart-engineer',
    ]);
  });

  it('filters BOTH skills and roles when mapping.enabledSquads is specified', () => {
    // Restrict the full example to web only.
    const webOnly = {
      ...basePaths('enabled-web'),
      enabledSquads: ['web'],
      roles: EXAMPLE_MAPPING.roles,
    };
    assert.deepEqual([...resolveActiveSquads(MANIFEST, webOnly)], ['web']);
    const webPairs = collectPairs(MANIFEST, webOnly);
    assert.deepEqual(skillNamesFromPairs(webPairs), ['knowledge-retrospective', 'squad-orchestration']);
    assert.deepEqual(roleSlugsFromPairs(webPairs), [
      'architect',
      'backend-engineer',
      'coordinator',
      'frontend-engineer',
      'product-manager',
      'qa-engineer',
    ]);

    // Restrict the same mapping to Godot only.
    const godotOnly = {
      ...basePaths('enabled-godot'),
      enabledSquads: ['godot'],
      roles: EXAMPLE_MAPPING.roles,
    };
    assert.deepEqual([...resolveActiveSquads(MANIFEST, godotOnly)], ['godot']);
    const godotPairs = collectPairs(MANIFEST, godotOnly);
    assert.equal(skillNamesFromPairs(godotPairs).length, 8);
    assert.deepEqual(roleSlugsFromPairs(godotPairs), [
      'godot-engine-architect',
      'godot-game-designer',
      'godot-gameplay-engineer',
      'godot-producer',
      'godot-qa-engineer',
      'godot-ui-techart-engineer',
    ]);
  });

  it('adds the six desktop Bots without changing the existing two-team mapping or global skill targets', () => {
    const paths = basePaths('desktop');
    const roles = EXAMPLE_MAPPING.roles;
    const desktop = ['automation', 'graphics', 'interaction', 'lead', 'runtime', 'verification'];
    const legacy = Object.fromEntries(Object.entries(roles).filter(([slug]) => !desktop.includes(slug)));
    const original = collectPairs(MANIFEST, { ...paths, roles: legacy });
    assert.equal(roleSlugsFromPairs(original).length, 12);
    assert.ok(roleSlugsFromPairs(original).every(slug => !desktop.includes(slug)));
    const all = collectPairs(MANIFEST, { ...paths, roles });
    assert.deepEqual(roleSlugsFromPairs(all), [...roleSlugsFromPairs(original), ...desktop].sort());
    assert.deepEqual(skillNamesFromPairs(all), skillNamesFromPairs(original));
    const only = collectPairs(MANIFEST, {
      ...paths, enabledSquads: ['desktop'], symlinkTargets: [],
      roles: { ...roles, lead: { ...roles.lead, botSkills: ['squad-orchestration'] } },
    });
    assert.deepEqual(roleSlugsFromPairs(only), desktop);
    assert.deepEqual(skillNamesFromPairs(only), ['knowledge-retrospective', 'squad-orchestration']);
    const protocol = only.filter(p => p.label.startsWith('skill:squad-orchestration/'));
    assert.ok(protocol.length > 0 && protocol.every(p =>
      p.livePath.startsWith(path.join(paths.botsRoot, roles.lead.dir, 'skills', 'squad-orchestration') + path.sep)));
    assert.match(soulFor('lead'), /^# Ada\n/);
  });

  it('rejects invalid selections and checks each supplied role before filtering', () => {
    const emptyEnabled = {
      ...basePaths('empty-enabled'),
      enabledSquads: [],
      roles: EXAMPLE_MAPPING.roles,
    };
    assert.throws(() => resolveActiveSquads(MANIFEST, emptyEnabled), /non-empty array/);
    assert.throws(() => resolveTargetSkills(MANIFEST, emptyEnabled), /non-empty array/);
    assert.throws(() => collectPairs(MANIFEST, emptyEnabled), /non-empty array/);

    assert.throws(
      () => resolveActiveSquads(MANIFEST, { ...basePaths('bad-sq'), enabledSquads: ['unknown-squad'] }),
      /Unknown squad/,
    );

    const roles = { coordinator: { dir: '  bot  ' }, 'godot-producer': { dir: ' ' } };
    for (const cfg of [{ roles }, { roles, enabledSquads: ['web'] }]) {
      assert.throws(() => collectPairs(MANIFEST, cfg), /Invalid Bot directory/);
    }
    const pairs = collectPairs(MANIFEST, { roles: { coordinator: roles.coordinator }, skills: [] });
    assert.ok(pairs.some(p => p.label === 'role:coordinator/SOUL.md -> bot/SOUL.md'));
  });

  it('refuses malformed paths and overrides instead of defaulting or silently skipping a role', () => {
    for (const bad of [
      { agentsSkillRoot: 'elsewhere' }, { enabledSquad: ['web'] }, { mirrorTarget: ['/skip'] },
      { agentsSkillsRoot: [] }, { agentsSkillsRoot: '' }, { botsRoot: {} }, { botsRoot: null },
      { symlinkTargets: [null] }, { mirrorTargets: 'old' }, { symlinkTargets: [' '] },
      { skillTargetOverrides: { 'godot-qaa': 'wrong' } }, { skillTargetOverrides: { 'godot-qa': '' } },
      { roles: { coordinator: { dir: [] } }, enabledSquads: ['web'] },
      { roles: { coordinator: { dir: 'one' }, architect: { dir: null } } },
    ]) assert.throws(() => collectPairs(MANIFEST, { skills: ['godot-qa'], ...bad }), /Invalid|Unknown/);
  });

  function sandboxSync(name) {
    const dir = path.join(tmpRoot, name);
    for (const item of ['scripts', 'skills', 'squad.manifest.json', 'squads', 'COORDINATION.md']) {
      fs.cpSync(path.join(ROOT, item), path.join(dir, item), { recursive: true });
    }
    const root = path.join(tmpRoot, 'personal');
    const skill = path.join(root, 'godot-qa');
    fs.mkdirSync(skill, { recursive: true });
    const config = { skills: ['godot-qa'], agentsSkillsRoot: root };
    const run = (args, mapping = config, preload) => {
      fs.writeFileSync(path.join(dir, 'local.mapping.json'), JSON.stringify(mapping));
      const argv = preload ? ['--require', preload] : [];
      return spawnSync(process.execPath, [...argv, 'scripts/sync.mjs', ...args],
        { cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: tmpRoot } });
    };
    return { dir, root, skill, config, run };
  }

  it('never substitutes the default mapping for an explicit blank path or misspelled key', () => {
    const { run, skill } = sandboxSync('no-default');
    for (const path of ['', '  ']) {
      assert.equal(run(['apply', '--mapping', path]).status, 1);
    }
    assert.equal(run(['apply'], { agentsSkillRoot: 'unused', skills: ['godot-qa'] }).status, 1);
    assert.deepEqual(fs.readdirSync(skill), []);
    assert.ok(!fs.existsSync(path.join(tmpRoot, '.agents')));
  });

  it('stops before writing when a local ownership option is misspelled', () => {
    const { run, root } = sandboxSync('role-typo');
    const botsRoot = path.join(tmpRoot, 'bots');
    for (const typo of [{ managePrinciple: false }, { botSkill: ['squad-orchestration'] }]) {
      const mapping = {
        botsRoot, agentsSkillsRoot: root, skills: ['squad-orchestration'],
        roles: { coordinator: { dir: 'lead', ...typo } },
      };
      const result = run(['apply'], mapping);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Unknown mapping key: roles\.coordinator\./);
      assert.ok(!fs.existsSync(botsRoot));
      assert.ok(!fs.existsSync(path.join(root, 'squad-orchestration')));
    }
  });

  it('diff and apply agree on the owner execute bit', () => {
    const { run, root, config } = sandboxSync('mode');
    const selected = { ...config, skills: ['squad-orchestration'], botsRoot: tmpRoot,
      roles: { coordinator: { dir: 'lead', botSkills: ['squad-orchestration'] } } };
    assert.equal(run(['apply'], selected).status, 0);
    const file = path.join(tmpRoot, 'lead/skills/squad-orchestration/scripts/runtime_inspect.mjs');
    assert.ok(!fs.existsSync(path.join(root, 'squad-orchestration')));
    for (const mode of [0o641, 0o600]) {
      fs.chmodSync(file, mode);
      const diff = run(['diff'], selected);
      assert.equal(diff.status, 1);
      assert.ok(diff.stdout.includes(`expected 0${(mode | 0o100).toString(8)}`));
      assert.equal(run(['apply'], selected).status, 0);
      assert.equal(fs.statSync(file).mode & 0o777, mode | 0o100);
      assert.equal(run(['diff'], selected).status, 0);
    }
  });

  it('warns about missing adapters in mixed mappings without adding recipients', () => {
    const { run } = sandboxSync('mixed-adapters');
    const botsRoot = path.join(tmpRoot, 'bots');
    const mapping = { botsRoot, skills: ['squad-orchestration'], roles: {
      coordinator: { dir: 'web', botSkills: ['squad-orchestration'] },
      lead: { dir: 'desktop' },
    } };
    const preview = run(['apply', '--dry-run'], mapping);
    assert.equal(preview.status, 0);
    assert.match(preview.stderr, /No local squad-orchestration adapter planned for lead/);
    assert.doesNotMatch(preview.stdout, /desktop\/skills/);
    assert.ok(!fs.existsSync(botsRoot));
    assert.equal(run(['apply', '--dry-run'], { ...mapping, enabledSquads: ['web'] }).stderr, '');
  });

  it('stops before changing a marked copy or distributing an extra file', () => {
    const { dir, root, skill, config, run } = sandboxSync('owner');
    const marker = path.join(skill, '.magpie-library');
    fs.writeFileSync(marker, 'owned');
    for (const mapping of [
      { ...config, skills: ['godot-ui-techart', 'godot-qa'] },
      { ...config, skillTargetOverrides: { 'godot-qa': skill } },
    ]) {
      for (const flags of [[], ['--dry-run']]) {
        const result = run(['apply', ...flags], mapping);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Magpie/);
        assert.deepEqual(fs.readdirSync(root), ['godot-qa']);
        assert.deepEqual(fs.readdirSync(skill), ['.magpie-library']);
      }
    }
    fs.unlinkSync(marker);
    fs.writeFileSync(path.join(dir, 'squads/godot/skills/godot-qa/local-note.md'), 'unlisted');
    assert.equal(run(['apply']).status, 1);
    assert.deepEqual(fs.readdirSync(skill), []);
  });

  it('does not print an unrelated file or follow an untrusted directory in diff and export', () => {
    const { root, skill, config, run } = sandboxSync('read');
    const other = path.join(tmpRoot, 'other');
    fs.mkdirSync(other);
    const note = path.join(other, 'SKILL.md');
    fs.writeFileSync(note, 'unrelated-note');
    fs.symlinkSync(note, path.join(skill, 'SKILL.md'));
    for (const parent of [false, true]) {
      if (parent) {
        fs.unlinkSync(path.join(skill, 'SKILL.md'));
        fs.rmdirSync(skill);
        fs.symlinkSync(other, path.join(root, 'godot-qa'), 'dir');
      }
      for (const action of ['diff', 'export']) {
        const result = run([action], { ...config, symlinkTargets: [path.join(tmpRoot, 'links')] });
        assert.ok(!result.stdout.includes(other));
        assert.equal(result.status, 1);
        assert.doesNotMatch(result.stdout + result.stderr, /unrelated-note/);
        assert.match(result.stdout + result.stderr, /redirected path/);
      }
    }
  });

  it('preflights all writes and preserves existing access bits', () => {
    const { skill, run } = sandboxSync('permissions');
    const body = path.join(skill, 'SKILL.md');
    const ref = path.join(skill, 'references/qa-acceptance-template.md');
    fs.mkdirSync(path.dirname(ref));
    fs.writeFileSync(body, 'old', { mode: 0o600 });
    fs.writeFileSync(ref, 'old');
    fs.chmodSync(ref, 0o444);
    for (const flags of [[], ['--dry-run']]) {
      assert.equal(run(['apply', ...flags]).status, 1);
      assert.equal(fs.readFileSync(body, 'utf8'), 'old');
    }
    fs.chmodSync(ref, 0o600);
    const applied = run(['apply']);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.statSync(body).mode & 0o777, 0o600);
    assert.equal(fs.statSync(ref).mode & 0o777, 0o600);
  });

  it('undoes completed writes and links after a later failure, leaving intervening edits alone', () => {
    const { dir, skill, config, run } = sandboxSync('rollback');
    const body = path.join(skill, 'SKILL.md');
    fs.writeFileSync(body, 'old', { mode: 0o600 });
    const links = ['first', 'last'].map(k => path.join(tmpRoot, k));
    const injection = path.join(dir, 'fault.cjs');
    for (const changed of [false, true]) {
      fs.writeFileSync(injection, `const fs = require('node:fs');
const link = fs.symlinkSync;
fs.symlinkSync = (target, dest) => {
  if (dest.includes('/last/')) {
    if (${changed}) fs.writeFileSync(${JSON.stringify(body)}, 'later edit');
    throw Error('test failure');
  }
  return link(target, dest);
};`);
      const result = run(['apply'], { ...config, symlinkTargets: links }, injection);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /test failure/);
      assert.match(result.stderr + result.stdout, /Backup/);
      assert.equal(fs.readFileSync(body, 'utf8'), changed ? 'later edit' : 'old');
      assert.equal(fs.statSync(body).mode & 0o777, 0o600);
      assert.deepEqual(fs.readdirSync(skill), ['SKILL.md']);
      for (const link of links) assert.ok(!fs.existsSync(link));
      if (changed) assert.match(result.stderr, /preserved/i);
    }
  });

  it('never expands a role typo, blank mapping or cross-team skill into an Orca install', () => {
    const web = { coordinator: { dir: 'lead' } };
    const typo = { 'qa-enginer': { dir: 'qa' } };
    for (const mapping of [
      { roles: typo }, { roles: { ...web, ...typo } },
      { roles: { coordinator: { dir: '   ' } } },
      { roles: typo, enabledSquads: ['web'] },
      { roles: web, skills: ['godot-qa'] },
      { enabledSquads: ['web'], skills: ['squad-orchestration', 'godot-qa'] },
    ]) {
      assert.throws(() => collectPairs(MANIFEST, mapping), /Unknown role|Invalid Bot directory|outside selected/);
    }
    const skills = resolveTargetSkills(MANIFEST, { roles: web, skills: ['knowledge-retrospective'] });
    assert.deepEqual(skills.map(sk => sk.name), ['knowledge-retrospective']);
    assert.deepEqual(resolveTargetSkills(MANIFEST, { roles: web, skills: [] }), []);
  });

  it('requires a selection before sync and still allows a skills-only mapping', () => {
    const file = path.join(tmpRoot, 'empty.json');
    const paths = basePaths();
    for (const mapping of [{}, { roles: {} }, { roles: null }]) {
      assert.throws(() => resolveTargetSkills(MANIFEST, mapping), /No selection|Invalid roles/);
      fs.writeFileSync(file, JSON.stringify({ ...paths, ...mapping }));
      const run = spawnSync(process.execPath, [SYNC_SCRIPT, 'apply', '--mapping', file], { encoding: 'utf8' });
      assert.equal(run.status, 1);
      assert.match(run.stderr, /No selection|Invalid roles/);
      assert.ok(!fs.existsSync(paths.agentsSkillsRoot));
    }
    const pairs = collectPairs(MANIFEST, { ...paths, roles: {}, skills: ['godot-qa'] });
    assert.deepEqual(skillNamesFromPairs(pairs), ['godot-qa']);
    assert.deepEqual(roleSlugsFromPairs(pairs), []);
  });

  it('supports explicit mapping.skills override and rejects unknown skills', () => {
    const mapping = {
      ...basePaths('explicit-skills'),
      skills: ['squad-orchestration', 'squad-orchestration'],
      roles: EXAMPLE_MAPPING.roles,
    };
    assert.deepEqual(
      resolveTargetSkills(MANIFEST, mapping).map((s) => s.name),
      ['squad-orchestration'],
    );
    const pairs = collectPairs(MANIFEST, mapping);
    assert.deepEqual(skillNamesFromPairs(pairs), ['squad-orchestration']);
    assert.deepEqual(roleSlugsFromPairs(pairs), Object.keys(EXAMPLE_MAPPING.roles).sort());

    assert.throws(
      () => resolveTargetSkills(MANIFEST, { skills: ['non-existent-skill'] }),
      /Unknown skill/,
    );
  });

  it('round-trips renderSoul and unrenderSoul for custom names, local techSkill, and Godot roles', () => {
    const pmSoul = soulFor('product-manager');
    const pmCfg = { name: 'PM Lead', techSkill: 'custom-prd' };
    const renderedPm = renderSoul(pmSoul, '产品经理', pmCfg);
    assert.ok(renderedPm.startsWith('# PM Lead\n'));
    assert.ok(renderedPm.includes('custom-prd'));
    assert.equal(unrenderSoul(renderedPm, '产品经理', pmCfg), pmSoul);

    const feSoul = soulFor('frontend-engineer');
    const feCfg = { name: '前端工程师', techSkill: 'custom-fe' };
    const renderedFe = renderSoul(feSoul, '前端工程师', feCfg);
    assert.ok(renderedFe.includes('custom-fe'));
    assert.equal(unrenderSoul(renderedFe, '前端工程师', feCfg), feSoul);

    const prodSoul = soulFor('godot-producer');
    const prodCfg = { name: '游戏制作人' };
    const renderedProd = renderSoul(prodSoul, 'Kojima桑', prodCfg);
    assert.ok(renderedProd.startsWith('# 游戏制作人\n'));
    assert.equal(unrenderSoul(renderedProd, 'Kojima桑', prodCfg), prodSoul);
  });

  it('exports a read-only proposal even when all old headings survive', () => {
    const root = path.join(tmpRoot, 'export');
    const skill = path.join(root, 'squads/godot/skills/godot-qa/SKILL.md');
    const live = path.join(tmpRoot, 'live/godot-qa/SKILL.md');
    const before = '---\nname: godot-qa\ndescription: Example\n---\n## 方案评审\nKeep the contract.\n[check](references/qa-acceptance-template.md)\n';
    for (const folder of [path.dirname(skill), path.dirname(live), path.join(root, 'scripts')]) {
      fs.mkdirSync(folder, { recursive: true });
    }
    fs.copyFileSync(SYNC_SCRIPT, path.join(root, 'scripts/sync.mjs'));
    fs.copyFileSync(path.join(ROOT, 'scripts/definitions.mjs'), path.join(root, 'scripts/definitions.mjs'));
    for (const name of ['squad.manifest.json', 'squads/godot/squad.json']) fs.copyFileSync(path.join(ROOT, name), path.join(root, name));
    fs.writeFileSync(path.join(root, 'local.mapping.json'), JSON.stringify({
      agentsSkillsRoot: path.join(tmpRoot, 'live'), skills: ['godot-qa'],
    }));
    fs.cpSync(path.join(ROOT, 'squads/godot/skills/godot-qa'), path.dirname(skill), { recursive: true });
    fs.writeFileSync(skill, before);
    for (const text of ['## 方案评审\nLost.\n', 'Old copy.\n']) {
      fs.writeFileSync(live, text);
      for (const flags of [[], ['--dry-run']]) {
        const result = spawnSync(process.execPath, ['scripts/sync.mjs', 'export', ...flags],
          { cwd: root, encoding: 'utf8' });
        assert.equal(fs.readFileSync(skill, 'utf8'), before);
        assert.equal(result.status, 1);
        assert.match(result.stdout, /-Keep the contract\./);
        assert.match(result.stdout, /\+(Lost|Old copy)\./);
      }
    }
  });

  it('a Bot with unchanged headings and lost duties can only propose changes', () => {
    const root = path.join(tmpRoot, 'bot-export');
    const slug = 'coordinator';
    const source = path.join(root, 'squads/web/roles', slug, 'SOUL.md');
    const bot = path.join(tmpRoot, 'live', 'lead', 'SOUL.md');
    const mapping = { botsRoot: path.join(tmpRoot, 'live'), skills: [], roles: { [slug]: { dir: 'lead' } } };
    for (const f of ['scripts/sync.mjs', 'scripts/definitions.mjs', 'squad.manifest.json',
      'COORDINATION.md', 'squads/web/squad.json', 'squads/web/hosts/orca.md',
      'squads/web/workflows/web.md', 'squads/web/roles/coordinator/SOUL.md']) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), path.join(root, f));
    }
    fs.mkdirSync(path.dirname(bot), { recursive: true });
    fs.writeFileSync(path.join(root, 'local.mapping.json'), JSON.stringify(mapping));
    const original = fs.readFileSync(source, 'utf8');
    const full = soulFor(slug);
    const stale = full.replace(original.trim(), '旧版本条件');
    assert.notEqual(stale, full);
    fs.writeFileSync(bot, stale);
    const run = spawnSync(process.execPath, ['scripts/sync.mjs', 'export'], { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /旧版本条件/);
    assert.equal(fs.readFileSync(source, 'utf8'), original);
    assert.equal(fs.readFileSync(bot, 'utf8'), stale);
  });

  it('keeps maintenance and native-only skills out of all Orca sync sets', () => {
    const name = 'agent-squad-maintenance';
    const m = structuredClone(MANIFEST);
    m.skills.push({ name: 'new-method', squads: ['web'] });
    assert.ok(m.skills.some(sk => sk.name === name && sk.scope === 'maintenance'));
    const enabledSquads = m.squads.filter(s => s.orcaProfile).map(s => s.id);
    for (const sk of [name, 'new-method']) {
      assert.ok(!resolveTargetSkills(m, { enabledSquads }).some(s => s.name === sk));
      assert.throws(() => resolveTargetSkills(m, { skills: [sk] }), /Unknown skill/);
    }
  });

  it('rejects external, linked and occupied targets before writing any safe member', () => {
    const paths = basePaths('protected');
    const map = path.join(tmpRoot, 'local.json');
    const third = path.join(tmpRoot, '.config/magpie/library/skills');
    const existing = path.join(third, 'godot-qa');
    const file = path.join(existing, 'SKILL.md');
    fs.mkdirSync(existing, { recursive: true });
    fs.writeFileSync(file, 'personal edits');
    const alias = path.join(tmpRoot, 'linked');
    fs.symlinkSync(existing, alias, 'dir');
    const links = path.join(tmpRoot, 'links');
    fs.mkdirSync(links);
    const owned = path.join(links, 'godot-qa');
    fs.writeFileSync(owned, 'keep');
    const run = (...flags) => spawnSync(process.execPath, [SYNC_SCRIPT, 'apply', '--mapping', map, ...flags],
      { cwd: ROOT, encoding: 'utf8' });
    for (const config of [
      { mirrorTargets: [third] },
      { mirrorTargets: [path.join(tmpRoot, 'old-mirror')] },
      { skillTargetOverrides: { 'godot-qa': existing } },
      { skillTargetOverrides: { 'godot-qa': alias } },
      { symlinkTargets: [links] },
      { symlinkTargets: [paths.agentsSkillsRoot] },
      { symlinkTargets: [third] },
    ]) {
      fs.writeFileSync(map, JSON.stringify({ ...paths, skills: ['godot-ui-techart', 'godot-qa'], ...config }));
      for (const args of [['--dry-run'], []]) {
        const result = run(...args);
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /Apply stopped/);
        assert.equal(fs.readFileSync(file, 'utf8'), 'personal edits');
        assert.equal(fs.readFileSync(owned, 'utf8'), 'keep');
        assert.ok(!fs.existsSync(paths.agentsSkillsRoot));
      }
    }
  });

  it('handles skillTargetOverrides with symlinkTargets, and CLI apply/diff/export', () => {
    const envDir = path.join(tmpRoot, 'cli-dual');
    const customProtoDir = path.join(envDir, 'custom-godot/godot-squad-protocol');
    const mapPath = path.join(envDir, 'mapping.json');
    fs.mkdirSync(envDir, { recursive: true });
    fs.writeFileSync(
      mapPath,
      JSON.stringify({
        botsRoot: path.join(envDir, 'bots'),
        agentsSkillsRoot: path.join(envDir, 'skills'),
        symlinkTargets: [path.join(envDir, 'claude-skills')],
        skillTargetOverrides: {
          'godot-squad-protocol': customProtoDir,
        },
        roles: {
          ...EXAMPLE_MAPPING.roles,
          'product-manager': { dir: 'bot-2', name: '产品经理', techSkill: 'custom-prd' },
          'godot-producer': { dir: 'bot-7', name: '制作人' },
        },
      }, null, 2),
    );

    const { dir } = sandboxSync('dual-source');
    const run = args => spawnSync(process.execPath, ['scripts/sync.mjs', ...args], { cwd: dir, encoding: 'utf8' });

    const diffBefore = run(['diff', '--mapping', mapPath]);
    assert.equal(diffBefore.status, 1);

    const dryApply = run(['apply', '--mapping', mapPath, '--dry-run']);
    assert.equal(dryApply.status, 0, dryApply.stderr);
    assert.ok(!fs.existsSync(path.join(envDir, 'skills')));

    const applyRes = run(['apply', '--mapping', mapPath]);
    assert.equal(applyRes.status, 0, applyRes.stderr);

    // 7 skills under agentsSkillsRoot + 1 overridden under customProtoDir
    assert.deepEqual(fs.readdirSync(path.join(envDir, 'skills')).sort(), [
      'godot-architecture',
      'godot-game-design',
      'godot-gameplay',
      'godot-qa',
      'godot-ui-techart',
      'knowledge-retrospective',
      'squad-orchestration',
    ]);
    assert.ok(fs.existsSync(path.join(customProtoDir, 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(customProtoDir, 'references/godot-gates.md')));

    // Symlink target has all 8 symlinks, with overridden skill pointing to customProtoDir
    assert.equal(fs.readdirSync(path.join(envDir, 'claude-skills')).length, 8);
    assert.equal(
      fs.realpathSync(path.join(envDir, 'claude-skills/godot-squad-protocol')),
      fs.realpathSync(customProtoDir),
    );

    if (process.platform !== 'win32') {
      const mode = fs.statSync(path.join(envDir, 'bots/bot/skills/squad-orchestration/scripts/runtime_inspect.mjs')).mode & 0o777;
      assert.equal(mode, 0o755);
    }

    const diffAfter = run(['diff', '--mapping', mapPath]);
    assert.equal(diffAfter.status, 0, diffAfter.stdout + diffAfter.stderr);
    assert.match(diffAfter.stdout, /In sync: 0 differences/);

    const exportClean = run(['export', '--mapping', mapPath, '--dry-run']);
    assert.equal(exportClean.status, 0, exportClean.stderr);
    assert.match(exportClean.stdout, /Repo already matches live managed files/);

    // Verify enabledSquads CLI apply only writes web bots & skills
    const webMapPath = path.join(envDir, 'web-only-mapping.json');
    const webRoot = path.join(envDir, 'web-run');
    fs.writeFileSync(
      webMapPath,
      JSON.stringify({
        botsRoot: path.join(webRoot, 'bots'),
        agentsSkillsRoot: path.join(webRoot, 'skills'),
        enabledSquads: ['web'],
        roles: EXAMPLE_MAPPING.roles,
      }, null, 2),
    );
    const applyWeb = run(['apply', '--mapping', webMapPath]);
    assert.equal(applyWeb.status, 0, applyWeb.stderr);
    assert.deepEqual(fs.readdirSync(path.join(webRoot, 'skills')).sort(), [
      'knowledge-retrospective',
      'squad-orchestration',
    ]);
    assert.deepEqual(fs.readdirSync(path.join(webRoot, 'bots')).sort(), [
      'bot',
      'bot-2',
      'bot-3',
      'bot-4',
      'bot-5',
      'bot-6',
    ]);
    assert.equal(run(['diff', '--mapping', webMapPath]).status, 0);
  });
});

it('keeps per-user notes out of the source and leaves opted-out engineering principles alone', () => {
  const cfg = { dir: 'bot', name: '主控', techSkill: 'sample', localNote: '按已确认的范围决策。', managePrinciples: false };
  const mapping = { roles: { coordinator: cfg } };
  const pairs = collectPairs(MANIFEST, mapping).filter(p => p.label.startsWith('role:'));
  assert.equal(pairs.length, 1);
  const live = pairs[0].expectedBytes.toString();
  assert.ok(live.includes(cfg.localNote));
  assert.equal(pairs[0].unrenderFn(live), soulFor('coordinator'));
  assert.throws(() => collectPairs(MANIFEST, { roles: { coordinator: { ...cfg, localNote: 'x\ny' } } }), /Invalid localNote/);
  assert.throws(() => collectPairs(MANIFEST, { roles: { coordinator: { ...cfg, managePrinciples: 'yes' } } }), /Invalid managePrinciples/);
});

it('renders mapped Bot names only in the matching team roster, including names with spaces', () => {
  const roles = {
    lead: { dir: 'lead', name: '桌面总控', localNote: '本地备注' },
    interaction: { dir: 'ui', name: '桌面交互 UI' },
    verification: { dir: 'qa', name: '桌面质量' },
    architect: { dir: 'arch', name: '其他团队' },
  };
  const pairs = collectPairs(MANIFEST, { roles, skills: [] });
  const lead = pairs.find(p => p.label.startsWith('role:lead/SOUL')).expectedBytes.toString();
  assert.match(lead, /^# 桌面总控\n/);
  assert.match(lead, /bot:桌面交互 UI .*bot:桌面质量/);
  assert.match(lead, /bot:AI 与自动化工程师/);
  assert.doesNotMatch(lead, /bot:桌面 UI 工程师|bot:独立质量工程师|其他团队/);
  assert.ok(lead.trimEnd().endsWith('本地备注'));
  assert.ok(soulFor('lead').includes('bot:桌面 UI 工程师'));
  roles.interaction.name = roles.verification.name;
  assert.throws(() => collectPairs(MANIFEST, { roles, skills: [] }), /Ambiguous specialist/);
});

it('keeps Orca adapter files out of shared discovery, mirrors and standalone skill installs', () => {
  const name = 'squad-orchestration';
  const sk = MANIFEST.skills.find(s => s.name === name);
  const shared = { agentsSkillsRoot: 'shared', skills: [name], botsRoot: 'bots' };
  const paths = config => collectPairs(MANIFEST, { ...shared, ...config })
    .filter(p => p.label.startsWith('skill:') || p.label.startsWith('mirror(')).map(p => p.livePath);
  const files = (folder, list) => list.map(f => path.resolve(folder, name, f));
  const common = files('shared', sk.publicFiles);
  const local = files('bots/lead/skills', [...sk.publicFiles, ...sk.orcaFiles]);
  assert.deepEqual(paths({}).sort(), common.sort());
  assert.deepEqual(paths({ skillTargetOverrides: { [name]: 'other' } }).sort(), sk.publicFiles.map(f => path.resolve('other', f)).sort());
  assert.deepEqual(paths({ roles: { coordinator: { dir: 'lead' } }, mirrorTargets: ['copy'] }).sort(),
    [...common, ...files('copy', sk.publicFiles), ...local].sort());
  assert.deepEqual(paths({ roles: { coordinator: { dir: 'lead', botSkills: [name] } } }).sort(), local.sort());
  assert.deepEqual(paths({ roles: { coordinator: { dir: 'lead', botSkills: [] } } }).sort(), common);
});

it('scopes a host skill to explicit mapped Bots and respects the selected squad', () => {
  const name = 'squad-orchestration';
  const roles = {
    coordinator: { dir: 'lead', botSkills: [name] },
    architect: { dir: 'architect' },
    'godot-producer': { dir: 'producer', botSkills: [name] },
  };
  const m = { roles, botsRoot: 'bots', skills: [name] };
  const files = cfg => collectPairs(MANIFEST, cfg).filter(p => p.label.startsWith('skill:'));
  const both = files(m);
  assert.ok(both.length > 0);
  assert.equal(new Set(both.map(p => p.label)).size, both.length);
  assert.deepEqual(new Set(both.filter(p => p.livePath.endsWith('/SKILL.md')).map(p => p.livePath)),
    new Set(['lead', 'producer'].map(dir => path.resolve('bots', dir, 'skills', name, 'SKILL.md'))));
  const one = files({ ...m, enabledSquads: ['web'] });
  assert.equal(one.length * 2, both.length);
  assert.ok(one.every(p => p.livePath.includes('/lead/skills/')));
  assert.throws(() => files({ ...m, symlinkTargets: ['shared'] }), /Bot skills cannot/);
  assert.throws(() => files({ ...m, skillTargetOverrides: { [name]: 'dup' } }), /Bot skills cannot/);
  assert.throws(() => files({ roles: { architect: { dir: 'bot', botSkills: ['godot-qa'] } } }), /Invalid Bot skill/);
});

it('keeps the game methods and their attachments independent of personal skill distribution', () => {
  const team = loadManifest('godot');
  const methods = team.profiles.find(p => p.id === team.squads[0].orcaProfile).coreSkills
    .filter(name => team.skills.some(s => s.name === name && !s.scope));
  const protocol = 'godot-squad-protocol';
  const roles = Object.fromEntries(orcaRoles(team).map(role => [role.slug, {
    dir: role.slug,
    botSkills: [...new Set([protocol, ...role.recommendedSkills.filter(n => methods.includes(n))])],
  }]));
  const mapping = { roles, skills: methods, botsRoot: 'bots', agentsSkillsRoot: 'personal' };
  const pairs = collectPairs(team, mapping).filter(p => p.label.startsWith('skill:'));
  assert.ok(pairs.every(p => p.livePath.startsWith(path.resolve('bots') + path.sep)));
  for (const { dir, botSkills } of Object.values(roles)) {
    for (const name of botSkills) {
      const source = team.skills.find(sk => sk.name === name);
      for (const file of source.publicFiles) {
        const target = path.resolve('bots', dir, 'skills', name, file);
        const pair = pairs.find(p => p.livePath === target);
        assert.ok(pair, target);
        assert.deepEqual(pair.expectedBytes, fs.readFileSync(path.join(ROOT, source.path, file)));
      }
    }
  }
});
