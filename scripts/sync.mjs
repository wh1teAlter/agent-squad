#!/usr/bin/env node
/**
 * Apply repository-owned files to Orca. Reverse export is a read-only review.
 * Zero-dependency Node.js ESM (Node 24).
 */
import fs from 'node:fs';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ROOT, loadManifest, orcaRoles, orcaSoul, read, skillFiles } from './definitions.mjs';
const DEFAULT_MAPPING = path.join(ROOT, 'local.mapping.json');
const techNote = name => `\n本机专业方法可按需使用「${name}」。\n`;

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function expand(raw) {
  if (typeof raw !== 'string' || !raw.trim() || /[\0\r\n]/.test(raw)) throw new Error('Invalid mapping path');
  const value = raw.trim();
  if (value === '~') return os.homedir();
  if (value.startsWith('~/')) return path.resolve(os.homedir(), value.slice(2));
  return path.resolve(value);
}

function validateMapping(manifest, mapping) {
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!object(mapping)) throw new Error('Invalid mapping');
  const fields = ['botsRoot', 'agentsSkillsRoot', 'roles', 'skills', 'enabledSquads',
    'mirrorTargets', 'symlinkTargets', 'skillTargetOverrides', 'bannedTerms', '_squadSelectionHint'];
  for (const field of Object.keys(mapping)) {
    if (!fields.includes(field)) throw new Error(`Unknown mapping key: ${field}`);
  }
  for (const field of ['botsRoot', 'agentsSkillsRoot']) {
    if (Object.hasOwn(mapping, field)) expand(mapping[field]);
  }
  for (const field of ['mirrorTargets', 'symlinkTargets']) {
    if (!Object.hasOwn(mapping, field)) continue;
    if (!Array.isArray(mapping[field])) throw new Error(`Invalid ${field}`);
    mapping[field].forEach(expand);
  }
  const { roles = {}, skillTargetOverrides = {} } = mapping;
  if (!object(roles)) throw new Error('Invalid roles');
  if (!object(skillTargetOverrides)) throw new Error('Invalid skillTargetOverrides');
  for (const [name, folder] of Object.entries(skillTargetOverrides)) {
    if (!manifest.skills.some(sk => sk.orca && sk.name === name)) throw new Error(`Unknown skill override: ${name}`);
    expand(folder);
  }
  const available = new Map(orcaRoles(manifest).map(r => [r.slug, r.squad]));
  const roleFields = ['dir', 'name', 'techSkill', 'localNote', 'managePrinciples', 'botSkills'];
  for (const [slug, cfg] of Object.entries(roles)) {
    if (!available.has(slug)) throw new Error(`Unknown role in mapping.roles: ${slug}`);
    if (typeof cfg?.dir !== 'string' || ['', '.', '..'].includes(cfg.dir.trim()) || /[\\/\0\r\n]/.test(cfg.dir)) {
      throw new Error(`Invalid Bot directory for ${slug}`);
    }
    for (const key of Object.keys(cfg)) {
      if (!roleFields.includes(key)) throw new Error(`Unknown mapping key: roles.${slug}.${key}`);
    }
    if (cfg.botSkills !== undefined) {
      if (!Array.isArray(cfg.botSkills)) throw new Error(`Invalid botSkills for ${slug}`);
      const owner = available.get(slug);
      for (const name of cfg.botSkills) {
        if (!manifest.skills.some(sk => sk.orca && sk.name === name && sk.squads.includes(owner))) {
          throw new Error(`Invalid Bot skill: ${name}`);
        }
        if (Object.hasOwn(skillTargetOverrides, name) || mapping.symlinkTargets?.length) {
          throw new Error(`Bot skills cannot use shared path overrides or symlinkTargets: ${name}`);
        }
      }
    }
    if ('managePrinciples' in cfg && typeof cfg.managePrinciples !== 'boolean') {
      throw new Error(`Invalid managePrinciples for ${slug}`);
    }
    for (const key of ['name', 'techSkill', 'localNote']) {
      if (key in cfg && (typeof cfg[key] !== 'string' || /[\0\r\n]/.test(cfg[key]))) {
        throw new Error(`Invalid ${key} for ${slug}`);
      }
    }
  }
}

function localSuffix(cfg) {
  const tech = cfg.techSkill?.trim();
  const note = cfg.localNote?.trim();
  return (tech ? techNote(tech) : '') + (note ? `\n${note}\n` : '');
}

export function renderSoul(text, defaultName, cfg = {}) {
  const name = (cfg.name || defaultName || '').trim();
  let out = text;
  if (name && name !== defaultName) {
    const match = out.match(/^# [^\r\n]*(\r?\n|$)/);
    if (match) {
      out = `# ${name}\n${out.slice(match[0].length)}`;
    }
  }
  return out + localSuffix(cfg);
}

export function unrenderSoul(text, defaultName, cfg = {}) {
  const name = (cfg.name || defaultName || '').trim();
  let out = text;
  if (name && name !== defaultName) {
    const match = out.match(/^([^\r\n]*)(\r?\n|$)/);
    if (match && match[1].trim() === `# ${name}`) {
      out = `# ${defaultName}\n${out.slice(match[0].length)}`;
    }
  }
  const suffix = localSuffix(cfg);
  if (suffix && out.endsWith(suffix)) out = out.slice(0, -suffix.length);
  return out;
}

export function resolveActiveSquads(manifest, mapping = {}) {
  const validSquadIds = new Set(manifest.squads.filter(s => s.orcaProfile).map(s => s.id));

  validateMapping(manifest, mapping);
  const roleMap = mapping.roles ?? {};
  if (Object.prototype.hasOwnProperty.call(mapping, 'enabledSquads') && mapping.enabledSquads !== undefined) {
    if (!Array.isArray(mapping.enabledSquads) || mapping.enabledSquads.length === 0) {
      throw new Error('mapping.enabledSquads must be a non-empty array of squad IDs when specified');
    }
    const active = new Set();
    for (const rawId of mapping.enabledSquads) {
      if (typeof rawId !== 'string' || !rawId.trim()) {
        throw new Error(`Invalid squad ID in mapping.enabledSquads: ${JSON.stringify(rawId)}`);
      }
      const sqId = rawId.trim();
      if (!validSquadIds.has(sqId)) {
        throw new Error(`Unknown squad in mapping.enabledSquads: ${JSON.stringify(sqId)}`);
      }
      active.add(sqId);
    }
    return active;
  }

  return new Set(orcaRoles(manifest).filter(r => Object.hasOwn(roleMap, r.slug)).map(r => r.squad));
}

export function resolveTargetSkills(manifest, mapping = {}) {
  const teams = new Set(manifest.squads.filter(s => s.orcaProfile).map(s => s.id));
  const allSkills = manifest.skills.filter(sk => sk.orca === true && sk.squads.some(id => teams.has(id)));
  const selected = resolveActiveSquads(manifest, mapping);
  const inScope = sk => selected.size === 0 || sk.squads.some(id => selected.has(id));
  const byName = new Map(allSkills.map((sk) => [sk.name, sk]));

  if (Object.prototype.hasOwnProperty.call(mapping, 'skills') && mapping.skills !== undefined) {
    if (!Array.isArray(mapping.skills)) {
      throw new Error('mapping.skills must be an array of skill names when specified');
    }
    const out = [];
    const seen = new Set();
    for (const rawName of mapping.skills) {
      if (typeof rawName !== 'string' || !byName.has(rawName)) {
        throw new Error(`Unknown skill in mapping.skills: ${JSON.stringify(rawName)}`);
      }
      if (!inScope(byName.get(rawName))) throw new Error(`Skill outside selected squads: ${rawName}`);
      if (!seen.has(rawName)) {
        seen.add(rawName);
        out.push(byName.get(rawName));
      }
    }
    return out;
  }

  if (!selected.size) throw new Error('No selection. Set roles, enabledSquads or skills in the mapping.');
  return allSkills.filter(inScope);
}

function resolveSkillTargetDir(sk, mapping, skillsRoot) {
  const override = mapping.skillTargetOverrides?.[sk.name];
  if (override !== undefined) return { dir: expand(override), overridden: true };
  return { dir: path.join(skillsRoot, sk.name), overridden: false };
}

export function collectPairs(manifest, mapping, warn) {
  const activeSquads = resolveActiveSquads(manifest, mapping);
  const pairs = [];
  const skillsRoot = expand(mapping.agentsSkillsRoot ?? '~/.agents/skills');
  const mirrorRoots = (mapping.mirrorTargets || []).map(expand);
  const selectedSkills = resolveTargetSkills(manifest, mapping);

  const botsRoot = expand(mapping.botsRoot ?? '~/.orca/bots');
  const roleMap = mapping.roles || {};
  for (const sk of selectedSkills) {
    // Explicit Bot recipients keep a host-specific skill out of global discovery.
    const recipients = orcaRoles(manifest).filter(r => roleMap[r.slug]?.botSkills?.includes(sk.name));
    const { dir, overridden } = resolveSkillTargetDir(sk, mapping, skillsRoot);
    // Legacy shared installs still need a complete local adapter on each mapped lead.
    // Never put the host-only files in a shared folder, override or mirror.
    const local = sk.orcaFiles && !recipients.length
      ? orcaRoles(manifest).filter(r => r.kind === 'coordinator' && roleMap[r.slug]
        && roleMap[r.slug].botSkills === undefined && r.recommendedSkills?.includes(sk.name))
      : recipients;
    const botDirs = local.filter(r => activeSquads.has(r.squad))
      .map(r => path.join(botsRoot, roleMap[r.slug].dir.trim(), 'skills', sk.name));
    if (warn && sk.orcaFiles?.length) {
      for (const role of orcaRoles(manifest)) {
        if (!roleMap[role.slug] || !activeSquads.has(role.squad) || local.includes(role)) continue;
        if (role.recommendedSkills?.includes(sk.name)) {
          warn(`[WARN] No local ${sk.name} adapter planned for ${role.slug}. Check roles.${role.slug}.botSkills before dispatch.`);
        }
      }
    }
    for (const rel of skillFiles(sk, { orca: botDirs.length > 0 })) {
      const shared = !recipients.length && sk.publicFiles.includes(rel);
      const targets = shared ? [dir, ...botDirs] : botDirs;
      const src = path.join(ROOT, sk.path, rel);
      const data = read(`${sk.path}/${rel}`, null);
      const isExec = src.endsWith('.mjs');
      for (const target of targets) {
        pairs.push({
          label: `skill:${sk.name}/${rel}` + (target !== dir ? ` -> ${path.relative(botsRoot, target)}` : ''),
          repoPath: src,
          livePath: path.join(target, rel),
          expectedBytes: data,
          isExec,
          unrenderFn: null,
        });
      }
      if (shared && !overridden) {
        for (const mroot of mirrorRoots) {
          const mirrorSkillDir = path.join(mroot, sk.name);
          if (path.resolve(mirrorSkillDir) === path.resolve(dir)) continue;
          const parentName = path.basename(path.dirname(mroot));
          const baseName = path.basename(mroot);
          pairs.push({
            label: `mirror(${parentName}/${baseName}):${sk.name}/${rel}`,
            repoPath: src,
            livePath: path.join(mirrorSkillDir, rel),
            expectedBytes: data,
            isExec,
            unrenderFn: null,
          });
        }
      }
    }
  }

  for (const role of orcaRoles(manifest)) {
    if (!activeSquads.has(role.squad) || !Object.hasOwn(roleMap, role.slug)) continue;
    const slug = role.slug;
    const cfg = roleMap[slug];
    const botDirName = cfg.dir.trim();
    const rdir = path.join(ROOT, role.path);
    const bdir = path.join(botsRoot, botDirName);
    const defaultName = role.defaultName;

    const soulSrc = path.join(rdir, 'SOUL.md');
    const soulRendered = Buffer.from(
      renderSoul(orcaSoul(manifest, role, roleMap), defaultName, cfg),
      'utf8',
    );
    pairs.push({
      label: `role:${slug}/SOUL.md -> ${botDirName}/SOUL.md`,
      repoPath: soulSrc,
      livePath: path.join(bdir, 'SOUL.md'),
      expectedBytes: soulRendered,
      isExec: false,
      unrenderFn: (raw) => unrenderSoul(raw, defaultName, cfg),
    });

    const epSrc = path.join(rdir, 'memory/engineering-principles.md');
    if (cfg.managePrinciples === false || !fs.existsSync(epSrc)) continue;
    pairs.push({
      label: `role:${slug}/engineering-principles.md -> ${botDirName}/memory/engineering-principles.md`,
      repoPath: epSrc,
      livePath: path.join(bdir, 'memory/engineering-principles.md'),
      expectedBytes: Buffer.from(read(`${role.path}/memory/engineering-principles.md`)),
      isExec: false,
      unrenderFn: null,
    });
  }

  return pairs;
}

function findLegacyScripts(pairs) {
  const found = [];
  for (const { livePath, isExec } of pairs) {
    if (!isExec) continue;
    const legacyPath = livePath.slice(0, -4) + '.py';
    if (!destinationIssue(legacyPath) && fs.existsSync(legacyPath)) {
      found.push({ legacyPath, replacement: path.basename(livePath) });
    }
  }
  return found;
}

function safeRealpath(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

function checkSymlinks(manifest, mapping) {
  const skillsRoot = expand(mapping.agentsSkillsRoot ?? '~/.agents/skills');
  const selectedSkills = resolveTargetSkills(manifest, mapping);
  const issues = [];
  for (const rawTarget of mapping.symlinkTargets || []) {
    const tdir = expand(rawTarget);
    for (const sk of selectedSkills) {
      const { dir: targetSkillDir } = resolveSkillTargetDir(sk, mapping, skillsRoot);
      const expectedDest = targetSkillDir;
      const link = path.join(tdir, sk.name);
      // Compare the declared hop, without resolving an unknown target or printing its path.
      const ok = !destinationIssue(link, true, true)
        && fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()
        && path.resolve(tdir, fs.readlinkSync(link)) === expectedDest;
      if (!ok) {
        issues.push({ link, expectedDest });
      }
    }
  }
  return issues;
}

function splitLines(text) {
  if (!text) return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function unifiedDiff(oldText, newText, fromFile, toFile, context = 3) {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  const ops = [];

  if (a.length * b.length <= 4_000_000) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        dp[i][j] = a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        ops.push({ type: ' ', line: a[i], oldNo: i + 1, newNo: j + 1 });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: '-', line: a[i], oldNo: i + 1, newNo: j + 1 });
        i += 1;
      } else {
        ops.push({ type: '+', line: b[j], oldNo: i + 1, newNo: j + 1 });
        j += 1;
      }
    }
    while (i < m) {
      ops.push({ type: '-', line: a[i], oldNo: i + 1, newNo: j + 1 });
      i += 1;
    }
    while (j < n) {
      ops.push({ type: '+', line: b[j], oldNo: i + 1, newNo: j + 1 });
      j += 1;
    }
  } else {
    a.forEach((line, idx) => ops.push({ type: '-', line, oldNo: idx + 1, newNo: 1 }));
    b.forEach((line, idx) => ops.push({ type: '+', line, oldNo: a.length + 1, newNo: idx + 1 }));
  }

  const changeIndices = [];
  ops.forEach((op, idx) => {
    if (op.type !== ' ') changeIndices.push(idx);
  });
  if (changeIndices.length === 0) return '';

  const hunks = [];
  let start = Math.max(0, changeIndices[0] - context);
  let end = Math.min(ops.length - 1, changeIndices[0] + context);
  for (let k = 1; k < changeIndices.length; k += 1) {
    const nextStart = Math.max(0, changeIndices[k] - context);
    const nextEnd = Math.min(ops.length - 1, changeIndices[k] + context);
    if (nextStart <= end + 1) {
      end = nextEnd;
    } else {
      hunks.push([start, end]);
      start = nextStart;
      end = nextEnd;
    }
  }
  hunks.push([start, end]);

  const out = [`--- ${fromFile}`, `+++ ${toFile}`];
  for (const [hStart, hEnd] of hunks) {
    const slice = ops.slice(hStart, hEnd + 1);
    const oldCount = slice.filter((o) => o.type !== '+').length;
    const newCount = slice.filter((o) => o.type !== '-').length;
    const oldStart = oldCount === 0 ? Math.max(0, slice[0].oldNo - 1) : slice[0].oldNo;
    const newStart = newCount === 0 ? Math.max(0, slice[0].newNo - 1) : slice[0].newNo;
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    for (const op of slice) {
      out.push(`${op.type}${op.line}`);
    }
  }
  return `${out.join('\n')}\n`;
}

function timestampStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function backupRelativePath(dst) {
  const home = path.resolve(os.homedir());
  const rel = path.relative(home, dst);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    return rel;
  }
  return dst.replace(/^\/+/, '');
}

function targetMode(oldMode, executable) {
  if (oldMode === undefined) return executable ? 0o755 : 0o644;
  return executable ? oldMode | 0o100 : oldMode;
}

function cmdDiff(manifest, mapping) {
  let changed = 0;
  const pairs = collectPairs(manifest, mapping);
  for (const { label, livePath: dst, expectedBytes: expected, isExec } of pairs) {
    const issue = destinationIssue(dst);
    if (issue) {
      console.log(`[SKIP] ${label}: ${issue}`);
      changed += 1;
      continue;
    }
    if (!fs.existsSync(dst)) {
      console.log(`[MISSING] ${label} (${dst})`);
      changed += 1;
      continue;
    }
    const actual = fs.readFileSync(dst);
    if (!actual.equals(expected)) {
      console.log(`[DIFF] ${label}`);
      const diff = unifiedDiff(
        actual.toString('utf8'),
        expected.toString('utf8'),
        `live:${dst}`,
        `repo:${label}`,
      );
      if (diff) process.stdout.write(diff);
      changed += 1;
    }
    if (process.platform !== 'win32' && isExec) {
      const mode = fs.statSync(dst).mode & 0o777;
      const expectedMode = targetMode(mode, isExec);
      if (mode !== expectedMode) {
        console.log(`[MODE] ${label} (${dst}): 0${mode.toString(8)} -> expected 0${expectedMode.toString(8)}`);
        changed += 1;
      }
    }
  }
  for (const { link, expectedDest } of checkSymlinks(manifest, mapping)) {
    console.log(`[SYMLINK] ${link} -> expected ${expectedDest}`);
    changed += 1;
  }
  const legacyList = findLegacyScripts(pairs);
  for (const { legacyPath, replacement } of legacyList) {
    console.log(
      `[LEGACY] ${legacyPath} (superseded by ${replacement}; not removed automatically — delete manually once unused)`,
    );
  }
  if (changed === 0) {
    if (legacyList.length > 0) {
      console.log(`In sync: 0 managed differences (${legacyList.length} legacy script notice(s) above).`);
    } else {
      console.log('In sync: 0 differences.');
    }
  } else {
    console.log(`\nTotal differences: ${changed}`);
  }
  return changed ? 1 : 0;
}

const keyFor = dst => process.platform === 'linux' ? dst : dst.toLowerCase();

function destinationIssue(dst, link = false, parentsOnly = false) {
  const normalized = keyFor(path.resolve(dst));
  if (/\/(?:\.config\/magpie|magpie\/library)(?:\/|$)/i.test(normalized.split(path.sep).join('/'))) return 'Magpie-managed';
  if (normalized === keyFor(ROOT) || normalized.startsWith(keyFor(ROOT) + path.sep)) return 'inside source repository';
  // Walk from the root so even a probe cannot descend into a redirected parent.
  const parts = [];
  for (let p = dst; path.dirname(p) !== p; p = path.dirname(p)) parts.push(p);
  for (const p of parts.reverse()) {
    if (parentsOnly && p === dst) return null;
    const stat = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!stat) return null;
    if (stat.isSymbolicLink()) return 'redirected path';
    if (p === dst) return link || !stat.isFile() || stat.nlink !== 1 ? 'occupied target' : null;
    if (!stat.isDirectory()) return 'invalid parent';
    if (fs.lstatSync(path.join(p, '.magpie-library'), { throwIfNoEntry: false })) return 'Magpie-managed';
  }
  return 'invalid target';
}

function requireWritable(file) {
  if (!(fs.statSync(file).mode & 0o222)) throw new Error(`Read-only target: ${file}`);
  fs.accessSync(file, fs.constants.W_OK);
}

// Prepare the entire file in the destination directory before replacing any old bytes.
function installFile(dst, bytes, mode, exists) {
  const tmp = path.join(path.dirname(dst), '.squad-' + randomUUID());
  try {
    fs.writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
    fs.chmodSync(tmp, mode);
    if (exists) fs.renameSync(tmp, dst);
    else fs.linkSync(tmp, dst);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function applyChanges(changes, backupDir) {
  const applied = [];
  const dirs = [];
  // Keep a recovery record even if the process is killed before the catch block runs.
  for (const item of changes) {
    if (!item.before) continue;
    const file = path.join(backupDir, item.backup);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, item.before, { flag: 'wx', mode: 0o600 });
  }
  const records = changes.map(({ before, bytes, ...record }) => ({
    ...record, original: before && digest(before), installed: bytes && digest(bytes),
  }));
  fs.writeFileSync(path.join(backupDir, 'changes.json'), JSON.stringify(records, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  try {
    for (const item of changes) {
      const { dst, before, oldMode, bytes, mode, link } = item;
      const issue = destinationIssue(dst, !!link);
      if (issue) throw new Error(`${issue}: ${dst}`);
      const parent = path.dirname(dst);
      const first = fs.mkdirSync(parent, { recursive: true });
      if (first) {
        for (let dir = parent; ; dir = path.dirname(dir)) {
          dirs.push(dir);
          if (dir === first) break;
        }
      }
      if (link) fs.symlinkSync(link, dst);
      else {
        if (before && (!fs.readFileSync(dst).equals(before) || (fs.statSync(dst).mode & 0o777) !== oldMode)) {
          throw new Error(`Changed since preview: ${dst}`);
        }
        installFile(dst, bytes, mode, !!before);
      }
      applied.push(item);
    }
  } catch (error) {
    for (const { dst, before, oldMode, bytes, mode, link } of applied.reverse()) {
      try {
        if (link) {
          if (destinationIssue(dst, true, true) || fs.readlinkSync(dst) !== link) {
            throw new Error('link changed');
          }
          fs.unlinkSync(dst);
        } else {
          if (destinationIssue(dst) || !fs.readFileSync(dst).equals(bytes) || (fs.statSync(dst).mode & 0o777) !== mode) {
            throw new Error('file changed');
          }
          if (before) installFile(dst, before, oldMode, true);
          else fs.unlinkSync(dst);
        }
      } catch (reason) {
        console.error(`Preserved for manual review: ${dst} (${reason.message})`);
      }
    }
    for (const dir of dirs.sort((a, b) => b.length - a.length)) {
      try { fs.rmdirSync(dir); } catch { /* Keep nonempty directories. */ }
    }
    throw error;
  }
}

function cmdApply(manifest, mapping, dryRun) {
  const pairs = collectPairs(manifest, mapping, console.warn);
  const links = checkSymlinks(manifest, mapping);
  const targets = new Set();
  const conflicts = [];
  const backups = path.join(ROOT, '.backups');
  const st = fs.lstatSync(backups, { throwIfNoEntry: false });
  if (st && !st.isDirectory()) conflicts.push('Unsafe backup directory');
  if (mapping.mirrorTargets?.length) conflicts.push('mirrorTargets are comparison-only. Verify ownership before preparing an independent mapping.');
  for (const item of [...pairs, ...links]) {
    const dst = item.livePath ?? item.link;
    const key = keyFor(dst);
    const issue = targets.has(key) ? 'duplicate target' : destinationIssue(dst, !!item.link);
    if (issue) conflicts.push(`${issue}: ${dst}`);
    targets.add(key);
  }
  for (const target of targets) {
    for (let p = path.dirname(target); p !== path.dirname(p); p = path.dirname(p)) {
      if (targets.has(p)) conflicts.push(`Conflicting file and directory targets: ${p}`);
    }
  }
  if (conflicts.length) {
    console.error(`Apply stopped before writing:\n${conflicts.join('\n')}`);
    return 1;
  }

  const changes = [];
  for (const { label, livePath: dst, expectedBytes: bytes, isExec } of pairs) {
    const before = fs.lstatSync(dst, { throwIfNoEntry: false }) ? fs.readFileSync(dst) : null;
    const oldMode = before ? fs.statSync(dst).mode & 0o777 : undefined;
    const mode = targetMode(oldMode, isExec);
    if (before?.equals(bytes) && mode === oldMode) continue;
    if (before) requireWritable(dst);
    changes.push({ dst, label, before, oldMode, bytes, mode, backup: before ? backupRelativePath(dst) : undefined });
  }
  for (const { link: dst, expectedDest: link } of links) changes.push({ dst, link });
  if (!changes.length) {
    console.log('Already up to date.');
    return 0;
  }
  for (const { dst } of changes) {
    let dir = path.dirname(dst);
    while (!fs.existsSync(dir)) dir = path.dirname(dir);
    requireWritable(dir);
    fs.accessSync(dir, fs.constants.X_OK);
  }
  requireWritable(st ? backups : ROOT);
  for (const { dst, label, link } of changes) {
    const message = link ? `LINK  ${dst} -> ${link}` : `APPLY ${label} -> ${dst}`;
    console.log((dryRun ? '[DRY-RUN] ' : '') + message);
  }
  if (!dryRun) {
    fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
    const backupDir = fs.mkdtempSync(path.join(backups, timestampStamp() + '-'));
    console.log(`Backup and recovery record: ${backupDir}`);
    applyChanges(changes, backupDir);
  }
  for (const { legacyPath } of findLegacyScripts(pairs)) console.log(`[NOTE] Legacy script kept: ${legacyPath}`);
  return 0;
}

function cmdExport(manifest, mapping) {
  let changes = 0;
  for (const { label, livePath, expectedBytes, unrenderFn } of collectPairs(manifest, mapping)) {
    if (label.startsWith('mirror(')) continue;
    const issue = destinationIssue(livePath);
    if (issue) {
      console.log(`[SKIP] ${label}: ${issue}`);
      changes += 1;
      continue;
    }
    if (!fs.existsSync(livePath)) {
      console.log(`[SKIP MISSING] ${label}`);
      changes += 1;
      continue;
    }
    const normalize = unrenderFn ?? (text => text);
    const current = normalize(expectedBytes.toString('utf8'));
    const candidate = normalize(fs.readFileSync(livePath, 'utf8'));
    if (current === candidate) continue;
    console.log(`[PROPOSAL] ${label}`);
    process.stdout.write(unifiedDiff(current, candidate, `rendered:${label}`, `live:${label}`)
      || '[Line ending differs]\n');
    changes += 1;
  }
  console.log(changes ? 'Review only. No source files changed.' : 'Repo already matches live managed files.');
  return changes ? 1 : 0;
}

function usage() {
  return 'Usage: node scripts/sync.mjs <diff|apply|export> [--mapping <path>] [--dry-run]';
}

function main(argv = process.argv.slice(2)) {
  if (argv.length === 0 || argv[0] === '-h' || argv[0] === '--help') {
    if (argv.length === 0) {
      console.error(usage());
      process.exit(2);
    }
    console.log(usage());
    return;
  }

  const action = argv[0];
  if (!['diff', 'apply', 'export'].includes(action)) {
    console.error(`Unknown action: ${action}\n${usage()}`);
    process.exit(2);
  }

  let parsed;
  try {
    parsed = parseArgs({
      args: argv.slice(1),
      options: {
        mapping: { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
      strict: true,
    });
  } catch (err) {
    console.error(`${err.message}\n${usage()}`);
    process.exit(2);
  }

  if (parsed.values.help) {
    console.log(usage());
    return;
  }

  const mappingPath = parsed.values.mapping === undefined ? DEFAULT_MAPPING : expand(parsed.values.mapping);
  if (!fs.existsSync(mappingPath)) {
    console.error(
      `Mapping file not found: ${mappingPath}\nCopy local.mapping.example.json to local.mapping.json first.`,
    );
    process.exit(1);
  }

  const manifest = loadManifest();
  const mapping = loadJson(mappingPath);
  const dryRun = Boolean(parsed.values['dry-run']);

  let code = 0;
  if (action === 'diff') {
    code = cmdDiff(manifest, mapping);
  } else if (action === 'apply') {
    code = cmdApply(manifest, mapping, dryRun);
  } else {
    code = cmdExport(manifest, mapping);
  }
  process.exitCode = code;
}

if (process.argv[1] && safeRealpath(process.argv[1]) === safeRealpath(fileURLToPath(import.meta.url))) {
  try { main(); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
