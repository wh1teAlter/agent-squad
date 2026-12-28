// Release assets only. Requires Info-ZIP, never installs a team or publishes anything.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build, buildPersonal, buildPortable } from './build.mjs';
import { ROOT, loadManifest, read, skillFiles } from './definitions.mjs';

assert.equal(process.argv.length, 3, 'Usage: node scripts/package.mjs <new-directory>');
const manifest = loadManifest();
const output = path.resolve(process.argv[2]);
const parent = fs.realpathSync(path.dirname(output));
assert.ok(parent !== ROOT && !parent.startsWith(ROOT + path.sep), 'Package outside the repository');
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, 'v' + manifest.version, 'Tag does not match source');
}
fs.mkdirSync(output);
const work = fs.mkdtempSync(path.join(output, '.build-'));
const sums = [];
const options = { cwd: work, env: { ...process.env, TZ: 'UTC', ZIPOPT: '', ZIP: '' } };

function pack(folder, label) {
  const dir = path.join(work, folder);
  const files = fs.readdirSync(dir, { recursive: true }).sort().filter(name => {
    const file = path.join(dir, name);
    const stat = fs.lstatSync(file);
    if (stat.isDirectory()) return false;
    assert.ok(stat.isFile() && !/[\r\n]/.test(name), `Unexpected package member: ${name}`);
    fs.chmodSync(file, name.endsWith('.mjs') ? 0o755 : 0o644);
    fs.utimesSync(file, 946684800, 946684800);
    return true;
  }).map(name => folder + '/' + name);
  const name = `Agent-Squad-v${manifest.version}-${label}.zip`;
  const archive = path.join(output, name);
  execFileSync('zip', ['-Xq9', archive, '-@'], { ...options, input: files.join('\n') + '\n' });
  execFileSync('unzip', ['-tq', archive], options);
  const entries = execFileSync('unzip', ['-Z1', archive], { ...options, encoding: 'utf8' });
  assert.deepEqual(entries.trimEnd().split('\n'), files);
  sums.push(createHash('sha256').update(fs.readFileSync(archive)).digest('hex') + '  ' + name);
}

try {
  buildPortable(path.join(work, 'portable'));
  pack('portable', 'Portable');
  buildPersonal(path.join(work, 'personal'));
  pack('personal', 'Personal');
  for (const { id } of manifest.profiles) {
    build(path.join(work, id), id);
    pack(id, id.replace(/(^|-)[a-z]/g, part => part.toUpperCase()));
  }
  const maintenance = manifest.skills.find(sk => sk.name === 'agent-squad-maintenance');
  for (const file of skillFiles(maintenance)) {
    const target = path.join(work, maintenance.name, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, read(`${maintenance.path}/${file}`, null), { flag: 'wx' });
  }
  pack(maintenance.name, 'Maintenance');
  fs.writeFileSync(path.join(output, 'SHA256SUMS'), sums.sort().join('\n') + '\n', { flag: 'wx' });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
