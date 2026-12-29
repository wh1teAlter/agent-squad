import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { buildPersonal } from '../scripts/build.mjs';
import { checkTextHygiene } from '../scripts/check.mjs';
import { ROOT, read } from '../scripts/definitions.mjs';

const source = 'rules/chrome-testing.md';
const fragment = 'payload/rules/chrome-testing.fragment.md';
const antigravity = 'payload/rules/chrome-testing.antigravity.md';
const description = 'macOS 自动化测试启动 Chrome/Chromium 时使用 mock keychain 与独立可丢弃测试资料目录。';
const header = Buffer.from(`---\ntrigger: always_on\ndescription: "${description}"\n---\n`);
const begin = '<!-- agent-squad rule:chrome-testing begin -->';
const end = '<!-- agent-squad rule:chrome-testing end -->';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = (dir, name) => fs.readFileSync(path.join(dir, name));

function scratch(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'squad-rules-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function fixture(dir) {
  const copy = path.join(dir, 'fixture');
  for (const item of ['scripts/build.mjs', 'scripts/definitions.mjs', 'scripts/check.mjs', 'squad.manifest.json',
    'COORDINATION.md', 'PERSONAL.md', 'skills', 'squads/engineering', 'rules']) {
    fs.cpSync(path.join(ROOT, item), path.join(copy, item), { recursive: true });
  }
  const { buildPersonal } = await import(pathToFileURL(path.join(copy, 'scripts/build.mjs')));
  return { copy, file: path.join(copy, source), buildPersonal };
}

function kit(dir) {
  const dest = path.join(dir, 'personal');
  const bundle = buildPersonal(dest);
  return { dest, bundle, a: bytes(dest, fragment), b: bytes(dest, antigravity) };
}

test('Personal discloses exactly two static materials, hashed and reversible including both boundary LFs', t => {
  const { dest, bundle, a, b } = kit(scratch(t));
  assert.deepEqual(a, Buffer.from(`\n${begin}\n${read(source).trim()}\n${end}\n`));
  for (const marker of [begin, end]) assert.equal(a.toString().split(marker).length, 2);
  assert.deepEqual(b.subarray(0, header.length), header);
  assert.deepEqual(b.subarray(header.length), a);
  assert.deepEqual(bundle.optionalRules, [{
    id: 'chrome-testing', description, materials: {
      fragment: { source: fragment, sha256: sha(a) },
      antigravity: { source: antigravity, sha256: sha(b) },
    },
  }]);
  assert.deepEqual(fs.readdirSync(path.join(dest, 'payload/rules')).sort(),
    ['chrome-testing.antigravity.md', 'chrome-testing.fragment.md']);
  assert.ok(bundle.files.every(f => !f.source.startsWith('payload/rules/')));
  const guide = bytes(dest, 'IMPORT.md');
  for (const token of [fragment, antigravity, header, begin, end, 'optionalRules', 'AGENTS.override.md',
    'consumers', 'external', 'created: true', '0700', '0600']) assert.ok(guide.includes(token), String(token));
});

test('Personal rejects missing, linked, empty, malformed or locally linked inputs before writing anything', async t => {
  const dir = scratch(t);
  const { copy, file, buildPersonal } = await fixture(dir);
  const out = path.join(dir, 'out');
  const rejects = reason => {
    assert.throws(() => buildPersonal(out), reason);
    assert.ok(!fs.existsSync(out));
  };
  fs.unlinkSync(file);
  rejects({ code: 'ENOENT' });
  fs.symlinkSync(path.join(copy, 'PERSONAL.md'), file);
  rejects(/regular repository file/);
  fs.unlinkSync(file);
  for (const [raw, error] of [
    ['', /Empty source/], [' \t\n', /Empty source/], ['test\r', /UTF-8 with LF/],
    ['test\r\nline', /UTF-8 with LF/], [Buffer.of(0xff), /UTF-8 with LF/],
    [' \n---\ntrigger: custom\n---\nbody', /frontmatter/],
    [`body\n${begin}`, /marker/], [`${end}\ntext`, /marker/], ['<!-- agent-squad other begin -->', /marker/],
    ['[link](../README.md)', /local link/], ['[ref]:\n> <local.md>', /local link/],
  ]) {
    fs.writeFileSync(file, raw);
    rejects(error);
  }
  fs.writeFileSync(file, '\n \ttrim me \n');
  buildPersonal(out);
  assert.deepEqual(bytes(out, fragment), Buffer.from(`\n${begin}\ntrim me\n${end}\n`));
  fs.writeFileSync(path.join(copy, 'rules/extra.md'), 'unexpected');
  const check = spawnSync(process.execPath, ['scripts/check.mjs'], { cwd: copy, encoding: 'utf8' });
  assert.equal(check.status, 1);
  assert.match(check.stderr, /Check registered files in rules/);
});

test('Personal output is byte-identical for different HOME, client roots and PATH', t => {
  const dir = scratch(t);
  const builds = ['empty', 'populated'].map(name => {
    const home = path.join(dir, name);
    fs.mkdirSync(home);
    if (name === 'populated') fs.writeFileSync(path.join(home, 'AGENTS.md'), 'private');
    const dest = home + '-kit';
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs'), dest, '--personal'], {
      env: { HOME: home, PATH: home, CODEX_HOME: home, CLAUDE_CONFIG_DIR: home, COPILOT_HOME: home },
    });
    return dest;
  });
  const [first, second] = builds;
  const tree = dest => fs.readdirSync(dest, { recursive: true }).sort();
  assert.deepEqual(tree(first), tree(second));
  for (const name of tree(first)) {
    if (fs.lstatSync(path.join(first, name)).isFile()) assert.deepEqual(bytes(first, name), bytes(second, name), name);
  }
});

test('home-relative hygiene still rejects private, application and keychain paths in real files', t => {
  const file = path.join(scratch(t), 'sample.md');
  for (const suffix of ['.agent-squad/private', 'Library/Application/other', 'Library/Keychains']) {
    fs.writeFileSync(file, ['~', suffix].join('/'));
    assert.throws(() => checkTextHygiene(file), /Non-allowlisted home-relative path/);
  }
  fs.writeFileSync(file, '~/.agent-squad/skills/example');
  checkTextHygiene(file);
});

// Manual contract simulations only. Each case operates on explicit scratch files.
// No client discovery, installer or shared import/rollback routine is exercised here.
const ruleName = 'agent-squad-chrome-testing.md';
const join = (...parts) => Buffer.concat(parts);

function snapshot(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  assert.ok(stat.isFile() && stat.nlink === 1 && fs.realpathSync(file) === file, 'unsafe target');
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode & 0o777, uid: stat.uid, gid: stat.gid,
    sha256: sha(fs.readFileSync(file)), mtime: stat.mtimeMs };
}

function outside(host, block) {
  const index = host.indexOf(block);
  assert.ok(index >= 0 && index === host.lastIndexOf(block), 'expected one complete block');
  const prefix = host.subarray(0, index);
  const suffix = host.subarray(index + block.length);
  for (const part of [prefix, suffix]) {
    assert.ok(!part.includes('rule:chrome-testing') && !part.includes(read(source).trim()), 'other marker or duplicate body');
  }
  return [prefix, suffix];
}

test('simulation: four independent selections use disjoint sources, including a rule without a profile', t => {
  const dir = scratch(t);
  const { bundle } = kit(dir);
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  for (const [team, rule] of [[false, false], [true, false], [false, true], [true, true]]) {
    const files = bundle.files.filter(f => team && f.profiles.includes('engineering') && f.clients.includes('codex'));
    const rules = bundle.optionalRules.filter(r => rule && r.id === 'chrome-testing');
    const selected = [...files.map(f => f.source), ...rules.map(r => r.materials.fragment.source)];
    assert.equal(new Set(selected).size, selected.length);
    assert.equal(selected.some(s => s.includes('/agents/') || s.includes('/skills/')), team);
    assert.equal(selected.includes(fragment), rule);
    assert.equal(selected.includes(antigravity), false);
    if (!rule && !team) assert.deepEqual(selected, []);
  }
  assert.deepEqual(fs.readdirSync(home), []);
});

test('simulation: append, upgrade once, preserve later edits, remove only a created empty host', async t => {
  const dir = scratch(t);
  const { a, b } = kit(dir);
  const { file, buildPersonal } = await fixture(dir);
  fs.appendFileSync(file, '\nTest-only change.\n');
  const other = path.join(dir, 'other');
  const next = buildPersonal(other);
  const upgraded = bytes(other, fragment);
  assert.notDeepEqual(a, upgraded);
  assert.notDeepEqual(b, bytes(other, antigravity));
  assert.equal(sha(upgraded), next.optionalRules[0].materials.fragment.sha256);
  const host = path.join(dir, 'AGENTS.md');
  const x = Buffer.from('X');
  const withBom = join(Buffer.of(0xef, 0xbb, 0xbf), Buffer.from('@RTK.md\r\n偏好\r\n'));
  for (const [original, edited] of [[null, false], [null, true], [Buffer.alloc(0), false],
    [x, false], [x, true], [withBom, false]]) {
    const created = original === null;
    if (!created) fs.writeFileSync(host, original, { flag: 'wx', mode: 0o640 });
    const before = snapshot(host);
    const prefix = original ?? Buffer.alloc(0);
    fs.writeFileSync(host, a, { flag: created ? 'wx' : 'a', mode: 0o600 });
    assert.deepEqual(fs.readFileSync(host), join(prefix, a));
    const installed = snapshot(host);
    const later = edited ? Buffer.from('\nLater user note') : Buffer.alloc(0);
    if (later.length) fs.appendFileSync(host, later);
    const [left, right] = outside(fs.readFileSync(host), a);
    fs.writeFileSync(host, join(left, upgraded, right));
    assert.deepEqual(fs.readFileSync(host), join(prefix, upgraded, later));
    const remaining = join(...outside(fs.readFileSync(host), upgraded));
    assert.deepEqual(remaining, join(prefix, later));
    if (created && !remaining.length) fs.unlinkSync(host);
    else fs.writeFileSync(host, remaining);
    const after = snapshot(host);
    if (created && !edited) assert.equal(after, null);
    else {
      assert.deepEqual(after, { ...(before ?? installed), mtime: after.mtime, sha256: sha(join(prefix, later)) });
      fs.unlinkSync(host);
    }
    t.diagnostic(JSON.stringify({ created, edited, ownership: 'block', before, installed, after }));
  }
  for (const [old, replacement] of [[a, upgraded], [b, bytes(other, antigravity)]]) {
    const target = path.join(dir, ruleName);
    fs.writeFileSync(target, old, { flag: 'wx', mode: 0o600 });
    const managed = snapshot(target);
    assert.equal(managed.sha256, sha(old));
    assert.throws(() => fs.writeFileSync(target, replacement, { flag: 'wx' }), { code: 'EEXIST' });
    fs.writeFileSync(target, replacement);
    assert.equal(snapshot(target).sha256, sha(replacement));
    fs.unlinkSync(target);
    assert.equal(snapshot(target), null);
  }
});

test('simulation: a complete external copy is borrowed, missing proof and damaged material stop edits', t => {
  const dir = scratch(t);
  const { a, b, dest, bundle } = kit(dir);
  const host = path.join(dir, 'AGENTS.md');
  const independent = path.join(dir, ruleName);
  const prefix = Buffer.from('owner');
  fs.writeFileSync(host, join(prefix, a));
  fs.writeFileSync(independent, b);
  const originals = [snapshot(host), snapshot(independent)];
  assert.deepEqual(outside(fs.readFileSync(host), a), [prefix, Buffer.alloc(0)]);
  assert.equal(originals[1].sha256, bundle.optionalRules[0].materials.antigravity.sha256);
  const ledger = path.join(dir, 'record.json');
  const borrowed = [host, independent].map(target => ({ target, ownership: 'external' }));
  fs.writeFileSync(ledger, JSON.stringify(borrowed), { flag: 'wx', mode: 0o600 });
  assert.deepEqual(JSON.parse(fs.readFileSync(ledger)), borrowed);
  fs.writeFileSync(ledger, '[]');
  assert.deepEqual([snapshot(host), snapshot(independent)], originals);
  for (const bad of [join(a, a), a.subarray(1), a.subarray(0, -1), join(a, Buffer.from(begin)),
    join(Buffer.from(end), a), read(source, null), join(a, read(source, null)), Buffer.from('unrelated')]) {
    fs.writeFileSync(host, bad);
    assert.throws(() => outside(fs.readFileSync(host), a), /complete block|other marker/);
    assert.deepEqual(fs.readFileSync(host), bad);
  }

  const record = { ...originals[1], bundle: sha(bytes(dest, 'bundle.json')), ownership: 'file' };
  function verify(previous, registered) {
    assert.ok(previous && registered, 'missing evidence');
    assert.equal(sha(previous), registered.bundle);
    const { materials } = JSON.parse(previous).optionalRules[0];
    assert.equal(materials.antigravity.sha256, registered.sha256);
    assert.deepEqual({ ...snapshot(independent), bundle: sha(previous), ownership: 'file' }, registered);
  }
  const previous = bytes(dest, 'bundle.json');
  verify(previous, record);
  assert.throws(() => verify(null, record), /missing evidence/);
  assert.throws(() => verify(previous, null), /missing evidence/);
  assert.throws(() => verify(previous, { ...record, ownership: 'external' }));
  assert.throws(() => verify(previous, { ...record, uid: record.uid + 1 }));
  assert.throws(() => verify(previous, { ...record, bundle: sha(a) }));
  fs.chmodSync(independent, 0o400);
  assert.throws(() => verify(previous, record));
  fs.chmodSync(independent, record.mode);
  fs.renameSync(independent, independent + '.old');
  assert.throws(() => verify(previous, record));
  fs.writeFileSync(independent, b, { mode: record.mode });
  assert.throws(() => verify(previous, record));
  fs.writeFileSync(independent, a);
  assert.throws(() => verify(previous, record));
  assert.deepEqual(fs.readFileSync(independent), a);
});

// Unrelated ledger entries must survive even when another target uses the same rule ID.
const retained = [
  { profile: 'engineering', client: 'codex' },
  { ruleId: 'chrome-testing', client: 'claude', ownership: 'external', target: 'another-account' },
];

function backup(dir, name, file) {
  const copy = path.join(dir, name);
  fs.writeFileSync(copy, fs.readFileSync(file), { flag: 'wx', mode: 0o600 });
  assert.equal(snapshot(copy).mode, 0o600);
  assert.deepEqual(fs.readFileSync(copy), fs.readFileSync(file));
}

test('simulation: one authorized custom root, two readers, per-account overrides and last withdrawal', t => {
  const dir = scratch(t);
  const { a, dest, bundle } = kit(dir);
  const root = path.join(dir, 'custom');
  const other = path.join(dir, 'reader');
  fs.mkdirSync(root);
  fs.mkdirSync(other);
  const original = path.join(root, 'AGENTS.md');
  const alias = path.join(other, 'AGENTS.md');
  const override = path.join(other, 'AGENTS.override.md');
  const ledger = path.join(dir, 'record.json');
  const backups = path.join(dir, 'backups');
  fs.writeFileSync(original, a, { flag: 'wx', mode: 0o600 });
  const installed = snapshot(original);
  const record = { ruleId: 'chrome-testing', client: 'codex', version: bundle.sourceVersion,
    target: original, bundle: sha(bytes(dest, 'bundle.json')), block: sha(a), ownership: 'block',
    created: true, createdDirs: [], installed, consumers: [{ account: 'first', entry: original }] };
  const readLedger = () => JSON.parse(fs.readFileSync(ledger));
  fs.writeFileSync(ledger, JSON.stringify([record, ...retained]), { flag: 'wx', mode: 0o600 });
  const unchanged = snapshot(ledger);
  assert.deepEqual(readLedger(), [record, ...retained]);
  assert.deepEqual(snapshot(original), installed);
  assert.deepEqual(snapshot(ledger), unchanged);
  assert.ok(!fs.existsSync(backups));

  fs.symlinkSync(original, alias);
  const reader = entry => {
    assert.equal(fs.realpathSync(entry), original, 'changed destination');
    const file = path.join(path.dirname(entry), 'AGENTS.override.md');
    if (!fs.lstatSync(file, { throwIfNoEntry: false })) return 'absent';
    assert.equal(fs.readFileSync(file, 'utf8').trim(), '', 'shadowed');
    return 'blank';
  };
  assert.throws(() => snapshot(alias), /unsafe target/);
  fs.writeFileSync(override, 'override');
  assert.equal(reader(original), 'absent');
  assert.throws(() => reader(alias), /shadowed/);
  fs.writeFileSync(override, ' \t\r\n');
  assert.equal(reader(alias), 'blank');

  fs.mkdirSync(backups, { mode: 0o700 });
  const second = { account: 'second', entry: alias };
  for (const expected of [[...record.consumers, second], [second]]) {
    const current = readLedger();
    if (expected.length === 2) current[0].consumers.push(second);
    else current[0].consumers.shift();
    backup(backups, String(expected.length), ledger);
    fs.writeFileSync(ledger, JSON.stringify(current));
    assert.deepEqual(readLedger(), [{ ...record, consumers: expected }, ...retained]);
    assert.deepEqual(snapshot(original), installed);
    assert.deepEqual(fs.readFileSync(alias), a);
    t.diagnostic(JSON.stringify({ consumers: expected.length, backups: fs.readdirSync(backups).length, installed }));
  }
  assert.deepEqual(fs.readdirSync(backups).sort(), ['1', '2']);
  const last = readLedger();
  const authorized = last[0];
  assert.deepEqual(authorized.consumers, [second]);
  assert.equal(reader(second.entry), 'blank');
  assert.equal(authorized.created, true);
  assert.deepEqual(outside(fs.readFileSync(original), a), [Buffer.alloc(0), Buffer.alloc(0)]);
  backup(backups, 'last-ledger', ledger);
  backup(backups, 'last-host', original);
  assert.deepEqual(snapshot(original), authorized.installed);
  fs.unlinkSync(original);
  assert.equal(snapshot(original), null);
  assert.equal(fs.readlinkSync(alias), original);
  assert.deepEqual(readLedger(), last);
  fs.writeFileSync(ledger, JSON.stringify(last.filter(row => row.target !== original)));
  assert.deepEqual(readLedger(), retained);
  t.diagnostic(JSON.stringify({ consumers: 0, backups: fs.readdirSync(backups).length,
    retained: readLedger().length, ledger: snapshot(ledger).sha256 }));

  // Simulate another reader redirecting its own alias after withdrawal.
  fs.unlinkSync(alias);
  fs.symlinkSync(ledger, alias);
  assert.throws(() => reader(alias), /changed destination/);
});

test('simulation: links, managed paths, historical Instructions and same-name Rules block co-writing', t => {
  const dir = scratch(t);
  const { a } = kit(dir);
  const root = path.join(dir, 'rules');
  fs.mkdirSync(root);
  const file = path.join(root, ruleName);
  fs.writeFileSync(file, a);
  const before = snapshot(file);
  fs.symlinkSync(root, path.join(dir, 'redirect'));
  assert.throws(() => snapshot(path.join(dir, 'redirect', ruleName)), /unsafe target/);
  const link = path.join(dir, 'link');
  fs.linkSync(file, link);
  assert.throws(() => snapshot(file), /unsafe target/);
  fs.unlinkSync(link);

  // The same bytes can be unclaimed, distributed, or a source for bidirectional updates.
  const marker = path.join(root, '.magpie-library');
  function checkOwner(inventory) {
    assert.ok(!fs.lstatSync(marker, { throwIfNoEntry: false }), 'managed directory');
    for (const entries of Object.values(inventory ?? {})) assert.ok(!entries.includes(file), 'other writer');
    assert.deepEqual(snapshot(file), before);
  }
  checkOwner(null); // Native-only account, no Orca or Magpie.
  const idle = { receivers: [], linkedSources: [], rules: [], applied: [] };
  checkOwner(idle);
  for (const key of Object.keys(idle)) {
    assert.throws(() => checkOwner({ ...idle, [key]: [file] }), /other writer/);
  }
  fs.writeFileSync(marker, '');
  assert.throws(() => checkOwner(idle), /managed directory/);
  assert.deepEqual(snapshot(file), before);
});

test('simulation: stale previews, failed append/replacement and unknown ledger outcomes', t => {
  const dir = scratch(t);
  const { a, b } = kit(dir);
  const host = path.join(dir, 'AGENTS.md');
  const ledger = path.join(dir, 'record.json');
  const saved = path.join(dir, 'saved');
  fs.writeFileSync(host, 'X', { mode: 0o640 });
  fs.writeFileSync(ledger, '{}', { mode: 0o600 });
  const first = snapshot(host);
  const second = snapshot(host);
  fs.mkdirSync(saved, { mode: 0o700 });
  assert.equal(fs.statSync(saved).mode & 0o777, 0o700);
  for (const file of [host, ledger]) {
    const backup = path.join(saved, path.basename(file));
    fs.writeFileSync(backup, fs.readFileSync(file), { flag: 'wx', mode: 0o600 });
    assert.equal(snapshot(backup).mode, 0o600);
    assert.equal(snapshot(backup).sha256, snapshot(file).sha256);
  }
  // A failure after backup leaves both original files untouched.
  assert.throws(() => fs.writeFileSync(host, a, { flag: 'wx' }), { code: 'EEXIST' });
  assert.deepEqual(snapshot(host), first);
  const oldLedger = snapshot(ledger);
  assert.equal(oldLedger.sha256, sha(bytes(saved, 'record.json')));
  // A writer holding the second preview must stop after the first append.
  fs.appendFileSync(host, a);
  const appended = snapshot(host);
  assert.equal(appended.sha256, sha(join(Buffer.from('X'), a)));
  assert.throws(() => assert.deepEqual(snapshot(host), second));
  assert.deepEqual(snapshot(host), appended);
  fs.writeFileSync(host, bytes(saved, 'AGENTS.md'));
  assert.deepEqual(snapshot(host), { ...first, mtime: snapshot(host).mtime });

  const target = path.join(dir, ruleName);
  const previous = Buffer.from(b.toString().replace(end, `Older fixture\n${end}`));
  fs.writeFileSync(target, previous, { flag: 'wx', mode: 0o600 });
  const original = snapshot(target);
  fs.writeFileSync(path.join(saved, ruleName), previous, { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(target, b);
  const replaced = snapshot(target);
  assert.equal(replaced.sha256, sha(b));
  // A failed ledger step after a replacement permits restoring its verified pre-image.
  assert.throws(() => fs.writeFileSync(path.join(ledger, 'invalid'), 'new'), { code: 'ENOTDIR' });
  assert.deepEqual(snapshot(ledger), oldLedger);
  assert.deepEqual(snapshot(target), replaced);
  fs.writeFileSync(target, bytes(saved, ruleName));
  assert.deepEqual(snapshot(target), { ...original, mtime: snapshot(target).mtime });

  fs.writeFileSync(target, b);
  const updated = snapshot(target);
  fs.writeFileSync(ledger, JSON.stringify({ material: sha(b) }));
  const written = snapshot(ledger);
  assert.equal(written.sha256, sha(JSON.stringify({ material: sha(b) })));
  // A failure after ledger write requires checking both post-images, in reverse order.
  assert.deepEqual(snapshot(ledger), written);
  fs.writeFileSync(ledger, bytes(saved, 'record.json'));
  assert.deepEqual(snapshot(ledger), { ...oldLedger, mtime: snapshot(ledger).mtime });
  assert.deepEqual(snapshot(target), updated);
  fs.writeFileSync(target, bytes(saved, ruleName));
  assert.deepEqual(snapshot(target), { ...original, mtime: snapshot(target).mtime });

  fs.writeFileSync(target, b);
  const expected = snapshot(target);
  fs.appendFileSync(target, 'third party');
  fs.writeFileSync(ledger, '{"owner":"other"}');
  assert.throws(() => assert.deepEqual(snapshot(target), expected));
  assert.throws(() => assert.deepEqual(snapshot(ledger), written));
  assert.deepEqual(fs.readFileSync(target), join(b, Buffer.from('third party')));
  assert.equal(fs.readFileSync(ledger, 'utf8'), '{"owner":"other"}');
  t.diagnostic(JSON.stringify({ first, appended, replaced, oldLedger, written, backups: fs.readdirSync(saved).length }));
});

function attributes(stat) {
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode & 0o777, uid: stat.uid, gid: stat.gid };
}

function directory(dir) {
  const stat = fs.lstatSync(dir);
  assert.ok(stat.isDirectory() && fs.realpathSync(dir) === dir, 'unsafe parent');
  return { path: dir, ...attributes(stat) };
}

for (const scenario of ['vacant', 'removed directories', 'other file', 'identical occupant', 'dangling link',
  'redirected parent', 'missing proof', 'unconfirmed correction', 'changed ledger', 'replaced after preview',
  'unconfirmed retry']) {
  test(`simulation: withdrawal failure with ${scenario}`, t => {
    const dir = scratch(t);
    const { dest, bundle, a, b } = kit(dir);
    const block = scenario === 'vacant';
    const recreate = scenario === 'removed directories';
    const client = block ? 'codex' : recreate ? 'claude' : 'antigravity';
    const material = block || recreate ? 'fragment' : 'antigravity';
    const data = material === 'fragment' ? a : b;
    const parent = path.join(dir, block ? '.codex' : recreate ? '.claude/rules' : '.gemini/config/rules');
    const file = path.join(parent, block ? 'AGENTS.md' : ruleName);
    const ledger = path.join(dir, 'record.json');
    const saved = path.join(dir, 'backups');
    const readLedger = () => JSON.parse(fs.readFileSync(ledger));
    const created = recreate ? [path.dirname(parent), parent] : [];
    const anchor = recreate ? dir : parent;
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    fs.mkdirSync(saved, { mode: 0o700 });
    fs.writeFileSync(file, data, { mode: 0o640, flag: 'wx' });
    const before = snapshot(file);
    const record = {
      ruleId: 'chrome-testing', client, target: file, version: bundle.sourceVersion,
      bundle: sha(bytes(dest, 'bundle.json')), material, sha256: sha(data),
      ownership: block ? 'block' : 'file', created: true, createdDirs: created.map(directory),
      installed: attributes(before), consumers: [{ account: 'last', entry: file }],
    };
    fs.writeFileSync(ledger, JSON.stringify([record, ...retained]), { mode: 0o600, flag: 'wx' });
    const old = snapshot(ledger);
    const base = directory(anchor);
    assert.deepEqual(readLedger(), [record, ...retained]);
    assert.equal(before.sha256, bundle.optionalRules[0].materials[material].sha256);
    assert.equal(directory(saved).mode, 0o700);
    backup(saved, 'original', file);
    backup(saved, 'old-ledger', ledger);

    // Hold the unlinked inode open so its number cannot be reused in this fixture.
    const original = fs.openSync(file, 'r');
    t.after(() => fs.closeSync(original));
    assert.deepEqual(snapshot(file), before);
    fs.unlinkSync(file);
    assert.equal(snapshot(file), null);
    for (const folder of created.toReversed()) {
      fs.rmdirSync(folder);
      assert.equal(fs.lstatSync(folder, { throwIfNoEntry: false }), undefined);
    }
    const deletion = { file, before, old, base, absent: true };
    const readOnly = fs.openSync(ledger, 'r');
    try {
      assert.throws(() => fs.ftruncateSync(readOnly, 0), e => ['EINVAL', 'EBADF', 'EPERM'].includes(e.code));
    } finally {
      fs.closeSync(readOnly);
    }
    assert.deepEqual(snapshot(ledger), old);
    assert.deepEqual(fs.readFileSync(ledger), bytes(saved, 'old-ledger'));

    if (scenario === 'other file') fs.writeFileSync(file, 'occupied');
    if (scenario === 'identical occupant') fs.writeFileSync(file, data, { flag: 'wx', mode: before.mode });
    if (scenario === 'dangling link') fs.symlinkSync(path.join(dir, 'absent'), file);
    if (scenario === 'redirected parent') {
      fs.rmdirSync(parent);
      fs.symlinkSync(dir, parent);
      assert.throws(() => directory(parent), /unsafe parent/);
      assert.ok(!fs.existsSync(path.join(dir, ruleName)));
      assert.deepEqual(snapshot(ledger), old);
      assert.deepEqual(readLedger(), [record, ...retained]);
      return;
    }
    assert.deepEqual(directory(anchor), base);
    if (fs.lstatSync(file, { throwIfNoEntry: false })) {
      const occupant = fs.lstatSync(file);
      assert.throws(() => fs.openSync(file, 'wx'), { code: 'EEXIST' });
      if (scenario === 'identical occupant') {
        const now = snapshot(file);
        assert.notEqual(now.ino, before.ino);
        assert.deepEqual(now, { ...before, ino: now.ino, mtime: now.mtime });
      } else if (scenario === 'other file') assert.equal(fs.readFileSync(file, 'utf8'), 'occupied');
      else assert.equal(fs.readlinkSync(file), path.join(dir, 'absent'));
      assert.deepEqual(attributes(fs.lstatSync(file)), attributes(occupant));
      assert.deepEqual(snapshot(ledger), old);
      assert.deepEqual(readLedger(), [record, ...retained]);
      t.diagnostic(JSON.stringify({ scenario, restored: false, pending: true, ledger: old.sha256 }));
      return;
    }

    // Record the identity from this exclusive creation, never infer it from later path contents.
    const rebuilt = record.createdDirs.map(prior => {
      fs.mkdirSync(prior.path, { mode: prior.mode });
      const result = directory(prior.path);
      assert.deepEqual(result, { ...prior, ino: result.ino });
      return result;
    });
    const fd = fs.openSync(file, 'wx', 0o600);
    let restored;
    try {
      fs.writeFileSync(fd, bytes(saved, 'original'));
      fs.fchmodSync(fd, before.mode);
      restored = attributes(fs.fstatSync(fd));
      assert.deepEqual(attributes(snapshot(file)), restored);
    } finally {
      fs.closeSync(fd);
    }
    const after = snapshot(file);
    assert.deepEqual(after, { ...before, ino: restored.ino, mtime: after.mtime });
    assert.notEqual(after.ino, readLedger()[0].installed.ino);
    assert.deepEqual(snapshot(ledger), old);
    // A later path snapshot cannot substitute for evidence from the exclusive handle.
    const receipt = { deletion, rebuilt, after, restored: scenario === 'missing proof' ? null : restored };
    const evidence = path.join(saved, 'steps.json');
    fs.writeFileSync(evidence, JSON.stringify(receipt), { flag: 'wx', mode: 0o600 });
    const proposed = { ...record, installed: restored, createdDirs: rebuilt };
    const checkEvidence = () => {
      const proof = JSON.parse(fs.readFileSync(evidence));
      assert.ok(proof.deletion?.absent && proof.restored, 'missing recovery proof');
      assert.deepEqual(proof.deletion, deletion);
      assert.deepEqual(snapshot(ledger), old, 'ledger changed');
      assert.deepEqual(fs.readFileSync(ledger), bytes(saved, 'old-ledger'));
      assert.deepEqual(readLedger(), [record, ...retained]);
      assert.equal(sha(bytes(dest, 'bundle.json')), record.bundle);
      assert.equal(sha(bytes(dest, bundle.optionalRules[0].materials[material].source)), record.sha256);
      assert.deepEqual(directory(anchor), base);
      assert.deepEqual(created.map(directory), proof.rebuilt);
      assert.deepEqual(snapshot(file), proof.after, 'target changed');
      assert.deepEqual(attributes(proof.after), proof.restored);
      assert.deepEqual(fs.readFileSync(file), bytes(saved, 'original'));
    };
    if (scenario !== 'missing proof') checkEvidence();
    const approval = scenario === 'unconfirmed correction' ? null : structuredClone(proposed);
    if (scenario === 'changed ledger') fs.writeFileSync(ledger, JSON.stringify([...readLedger(), { team: 'other' }]));
    if (scenario === 'replaced after preview') {
      fs.renameSync(file, file + '.moved');
      fs.writeFileSync(file, data, { mode: before.mode, flag: 'wx' });
      assert.notEqual(snapshot(file).ino, restored.ino);
    }
    const confirm = () => {
      checkEvidence();
      assert.deepEqual(approval, proposed, 'correction not authorized');
    };
    const stop = {
      'missing proof': /missing recovery proof/,
      'unconfirmed correction': /correction not authorized/,
      'changed ledger': /ledger changed/,
      'replaced after preview': /target changed/,
    }[scenario];
    if (stop) {
      const state = [snapshot(file), snapshot(ledger)];
      assert.throws(confirm, stop);
      assert.deepEqual([snapshot(file), snapshot(ledger)], state);
      assert.deepEqual(fs.readdirSync(saved).sort(), ['old-ledger', 'original', 'steps.json']);
      assert.deepEqual(readLedger()[0], record);
      t.diagnostic(JSON.stringify({ scenario, pending: true, old: before.ino, restored: after.ino }));
      return;
    }

    // A separate approval only corrects the identities on the original ledger.
    confirm();
    backup(saved, 'before-correction', ledger);
    confirm();
    const corrected = readLedger();
    corrected[0].installed = restored;
    corrected[0].createdDirs = rebuilt;
    fs.writeFileSync(ledger, JSON.stringify(corrected));
    assert.deepEqual(readLedger(), [proposed, ...retained]);
    assert.deepEqual(snapshot(file), after);
    assert.deepEqual(created.map(directory), rebuilt);
    const revised = snapshot(ledger);
    assert.notEqual(revised.sha256, old.sha256);

    // Re-preview the corrected registration. A correction alone cannot authorize deletion.
    const retry = { action: 'withdraw', ledger: revised, registration: readLedger()[0] };
    const verifyRetry = approval => {
      assert.deepEqual(approval, retry, 'new withdrawal approval required');
      assert.deepEqual(snapshot(ledger), revised);
      assert.deepEqual(readLedger(), [proposed, ...retained]);
      assert.deepEqual(directory(anchor), base);
      assert.deepEqual(created.map(directory), proposed.createdDirs);
      assert.deepEqual(snapshot(file), after);
      assert.deepEqual(attributes(snapshot(file)), proposed.installed);
      assert.deepEqual(fs.readFileSync(file), data);
    };
    assert.throws(() => verifyRetry(approval), /new withdrawal approval required/);
    if (scenario === 'unconfirmed retry') {
      assert.deepEqual(snapshot(ledger), revised);
      assert.deepEqual(snapshot(file), after);
      assert.equal(readLedger()[0].consumers.length, 1);
      assert.deepEqual(fs.readdirSync(saved).sort(), ['before-correction', 'old-ledger', 'original', 'steps.json']);
      return;
    }
    const authorizedRetry = structuredClone(retry);
    verifyRetry(authorizedRetry);
    backup(saved, 'retry-ledger', ledger);
    backup(saved, 'retry-original', file);
    verifyRetry(authorizedRetry);
    fs.unlinkSync(file);
    assert.equal(snapshot(file), null);
    for (const folder of rebuilt.toReversed()) {
      assert.deepEqual(directory(folder.path), folder);
      fs.rmdirSync(folder.path);
      assert.equal(fs.lstatSync(folder.path, { throwIfNoEntry: false }), undefined);
    }
    assert.deepEqual(snapshot(ledger), revised);
    fs.writeFileSync(ledger, JSON.stringify(readLedger().filter(row => row.target !== file)));
    assert.deepEqual(readLedger(), retained);
    assert.equal(snapshot(file), null);
    const backups = fs.readdirSync(saved).filter(name => name !== 'steps.json');
    assert.equal(backups.length, 5);
    t.diagnostic(JSON.stringify({ scenario, before, after, old: old.sha256, corrected: revised.sha256,
      final: snapshot(ledger).sha256, consumers: 0, retained: readLedger().length, backups: backups.length }));
  });
}
