// Maintainer build only. Never reads a user mapping or writes to a client.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROOT, read, skillFiles, checkSkillHeader, loadManifest, selectTeam, nativeName, job, coordination, orcaSoul } from './definitions.mjs';

const shared = ['codex', 'antigravity'];
const releaseStatus = manifest => manifest.version.includes('-') ? 'preview' : 'stable';

function codex({ name, description, body }) {
  // Keep all required keys above [features]. The parent owns sandbox and approvals.
  return `name = "${name}"
description = ${JSON.stringify(description)}
developer_instructions = ${JSON.stringify(body)}
[features]
apps = false
plugins = false
memories = false
request_permissions_tool = false
`;
}

function markdown({ name, description, body }, options) {
  return `---
name: ${name}
description: ${JSON.stringify(description)}
model: inherit
${options}
---
${body}
`;
}

function writeOutput(destination, sources) {
  const dir = path.resolve(destination);
  const parent = fs.realpathSync(path.dirname(dir));
  assert.ok(parent !== ROOT && !parent.startsWith(ROOT + path.sep), 'Build outside the source repository');
  fs.mkdirSync(dir);
  for (const [source, data] of sources) {
    const file = path.join(dir, source);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data, { flag: 'wx' });
  }
}

const json = data => JSON.stringify(data, null, 2) + '\n';

// Compatibility artifacts only. No local mapping, account, user name override or live Bot.
export function buildOrcaPreview(destination) {
  const manifest = loadManifest();
  const sources = new Map();
  for (const role of manifest.roles) {
    if (!manifest.squads.some(s => s.id === role.squad && s.orcaProfile)) continue;
    const { slug, squad, defaultName, aliases = [], kind, purpose, recommendedSkills = [] } = role;
    sources.set(`${role.path}/role.json`, json({ slug, squad, defaultName, aliases, kind, purpose, recommendedSkills }));
    sources.set(`${role.path}/SOUL.md`, orcaSoul(manifest, role));
    const memory = `${role.path}/memory/engineering-principles.md`;
    if (fs.existsSync(path.join(ROOT, memory))) sources.set(memory, read(memory));
  }
  writeOutput(destination, sources);
}

function renderProfile(manifest, id, personal = false) {
  const { profile, team, lead, specialists } = selectTeam(manifest, id ?? manifest.defaultProfile);
  const delivery = profile.mode === 'delivery';
  const files = [];
  const sources = new Map();

  function add(source, target, clients, content) {
    assert.ok(!files.some(f => f.target === target), `Duplicate target: ${target}`);
    const sha256 = createHash('sha256').update(content).digest('hex');
    files.push({ source, target, clients, sha256 });
    sources.set(source, content);
  }

  const roster = specialists.map(r => `${r.title ?? r.defaultName} ${nativeName(r)}`).join('、');
  const limit = delivery
    ? '遵守用户授权。只评方案时不改文件。不能运行测试时，只核对同版回执并注明未亲自执行。禁止提交、发布或外发。'
    : `本次只做方案。可用已授权的只读工具查阅${personal ? '本项目、岗位资料和所选技能的附件' : '本项目文件、岗位资料及所选技能的正文和附件'}，包括仅查看本地文件的命令。禁止写入、运行工程或测试、安装依赖、联网或外调。用户另有限制时遵守，缺少依据就标明未核对。`;
  const title = lead.title ?? lead.defaultName;
  const entry = `仅当用户明确要求${profile.when}，且当前是独立根会话时，担任${title}。若你已受委派或另有总控，请直接向上游回报，不再组队。
${roster ? `原生岗位为${roster}。` : '当前仅有负责人，不发起委派。'}
只用当前客户端的原生委派工具。岗位未加载时停止，不得让通用代理代班。
${limit}
${job(lead, profile.mode)}
${coordination(profile)}`;
  add('entry.md', 'AGENTS.md', shared,
    `\n<!-- agent-squad ${profile.id} begin -->\n以下规则仅适用于用户点名本队的独立根会话。其他任务和受委派岗位请忽略本段。\n${entry}\n<!-- agent-squad ${profile.id} end -->\n`);

  for (const role of [lead, ...specialists]) {
    const main = role === lead;
    const writer = delivery && role.mayEdit === true;
    const scope = writer ? '仅改派单明确列出的本岗文件。' : '全程只读。';
    const body = main ? entry : `你是${role.title ?? role.defaultName}。${limit}${scope}
${job(role, profile.mode)}
只向委派人回报，不转派，不审自己的成果。收到暂停要求立即停止。`;
    const description = delivery ? role.purpose : `${role.title ?? role.defaultName}，负责${team.name}的方案${main ? '协调' : '评审'}。`;
    const agent = { name: nativeName(role), description, body };
    if (!main) {
      add(`codex/${agent.name}.toml`, `.codex/agents/${agent.name}.toml`, ['codex'], codex(agent));
    }
    const claudeTools = main ? (roster ? `Agent(${specialists.map(nativeName).join(', ')}), Read, SendMessage` : 'Read')
      : writer ? 'Read, Skill, Edit, Write' : 'Read, Skill';
    const agTools = main ? (roster ? 'read_file, invoke_subagent, send_message' : 'read_file')
      : writer ? 'read_file, send_message, edit_file, write_file' : 'read_file, send_message';
    // A personal entry runs in the root conversation. A Claude lead file would also
    // advertise it for delegation by other agents, unlike a main-only Antigravity role.
    if (!personal || !main) {
      const cc = personal ? { ...agent, body: body + '\n个人技能目录是 ~/.claude/skills。读取技能提到的附件时从所选技能的目录解析相对路径，不在当前项目猜测位置。无法读取时说明未核对。' } : agent;
      add(`claude/${agent.name}.md`, `.claude/agents/${agent.name}.md`, ['claude'],
        markdown(cc, `tools: ${claudeTools}`));
    }
    add(`antigravity/${agent.name}.md`, `.agents/agents/${agent.name}.md`, ['antigravity'],
      markdown(agent, `mainAgent: ${main}\nsubagent: ${!main}\ntools: [${agTools}]\ncommandExecutionPolicy: "off"`));
  }

  for (const skill of profile.coreSkills ?? []) {
    for (const file of skillFiles(manifest.skills.find(s => s.name === skill))) {
      const source = `skills/${skill}/${file}`;
      const bytes = read(source, null);
      add(source, `.agents/${source}`, shared, bytes);
      add(source, `.claude/${source}`, ['claude'], bytes);
    }
  }

  const bundle = {
    profile: profile.id, team: team.name, mode: profile.mode, when: profile.when, coordinator: nativeName(lead),
    status: releaseStatus(manifest), sourceVersion: manifest.version, files,
  };
  return { bundle, sources, entry };
}

// Plain documents for hosts with no known role format. No client paths or implicit grants.
export function buildPortable(destination) {
  const manifest = loadManifest();
  const sources = new Map();
  const index = [`# Agent Squad · ${manifest.version}`,
    '在新会话中选一份团队文档，连同需求、授权与验收标准交给当前应用。只加载选中的团队。'];
  for (const profile of manifest.profiles) {
    const { team, lead, specialists } = selectTeam(manifest, profile.id);
    const file = `teams/${profile.id}.md`;
    const plan = profile.mode === 'plan';
    index.push(`- [${team.name}](${file}) · ${profile.when}（${plan ? '只评方案' : '可授权实施'}）`);
    const sections = [
      `# ${team.name} · ${profile.id} · ${manifest.version}`,
      `用户请求${profile.when}时使用。${plan ? '只做方案。禁止写入、运行工程或测试、联网和安装。' :
        '实施和测试分别需要授权。仅在指定范围工作，禁止提交、推送、发布和外发。'}`,
      '由根会话协调。若已受委派，只执行指定岗位的任务并回报。按宿主的实际权限和项目规则工作，岗位说明不授予工具权限。',
      '支持原生委派时，先确认可为不同实例提供对应岗位职责，再派发并等待真实回报。否则明确说明能力限制，按当前岗位处理获准部分，给出可交给另一独立会话的材料。单会话自检不能算独立复核。',
      coordination(profile),
    ];
    const methods = [];
    for (const name of profile.coreSkills ?? []) {
      const skill = manifest.skills.find(sk => sk.name === name);
      methods.push(`- [${name}](../${skill.path}/SKILL.md)` + (skill.description ? ` · ${skill.description}` : ''));
      for (const rel of skillFiles(skill)) {
        const source = `${skill.path}/${rel}`;
        sources.set(source, read(source, null));
      }
    }
    if (methods.length) sections.push('## 可用方法\n\n按需阅读正文和其中要求的附件。缺少资料时列出未核对项。\n\n' + methods.join('\n'));
    for (const role of [lead, ...specialists]) {
      const access = role === lead ? '总控' : !plan && role.mayEdit ? '仅改明确授权的文件' : '只读';
      sections.push(`# 岗位 · ${role.title ?? role.defaultName}（${access}）\n\n${job(role, profile.mode)}`);
    }
    sources.set(file, sections.join('\n\n') + '\n');
  }
  index.push('如应用只支持附件，请一并提供所选团队引用的技能正文与清单。无需写入应用配置。升级时换用新版目录，停用时解除引用，保留个人改动。');
  sources.set('IMPORT.md', index.join('\n\n') + '\n');
  writeOutput(destination, sources);
}

export function build(destination, id) {
  const { bundle, sources } = renderProfile(loadManifest(), id);
  sources.set('IMPORT.md', read('PROJECT.md'));
  // Write the manifest last. An interrupted output cannot be imported.
  sources.set('bundle.json', json(bundle));
  writeOutput(destination, sources);
  return bundle;
}

// Personal bundles contain only portable files. Installation is a separate, authorized step.
export function buildPersonal(destination) {
  const manifest = loadManifest();
  const sources = new Map();
  const targets = new Map();
  const profiles = [];
  function add(target, clients, data, id) {
    const source = 'payload/' + target.slice(1);
    const sha256 = createHash('sha256').update(data).digest('hex');
    const old = targets.get(target);
    if (old) {
      assert.equal(old.sha256, sha256, `Conflicting personal target: ${target}`);
      old.profiles.push(id);
      return;
    }
    sources.set(source, data);
    targets.set(target, { source, target, clients, sha256, profiles: [id] });
  }
  for (const { id } of manifest.profiles) {
    const { bundle, sources: rendered, entry } = renderProfile(manifest, id, true);
    const name = `squad-${id}`;
    assert.ok(!manifest.skills.some(s => s.name === name), `Entry conflicts with skill: ${name}`);
    const description = `用户明确请求${bundle.when}时使用。只在当前根会话组织工作，已受委派时不启动。`;
    const text = `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n${entry}\n`;
    checkSkillHeader(text, name);
    profiles.push({ id, name, when: bundle.when, mode: bundle.mode });
    add(`.agents/skills/${name}/SKILL.md`, shared, text, id);
    add(`.claude/skills/${name}/SKILL.md`, ['claude'], text, id);
    for (const file of bundle.files) {
      if (file.target === 'AGENTS.md') continue;
      const target = file.target.replace(/^\.agents\/agents\//, '.gemini/config/agents/');
      add(target, file.clients, rendered.get(file.source), id);
    }
  }
  const bundle = {
    scope: 'personal', status: releaseStatus(manifest), sourceVersion: manifest.version,
    profiles, files: [...targets.values()],
  };
  sources.set('IMPORT.md', read('PERSONAL.md'));
  sources.set('bundle.json', json(bundle));
  writeOutput(destination, sources);
  return bundle;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.ok(process.argv.length === 3 || process.argv.length === 4,
    'Usage: node scripts/build.mjs <new-directory> [profile-id|--personal|--portable|--orca-preview]');
  if (process.argv[3] === '--portable') {
    buildPortable(process.argv[2]);
    console.log('Portable Markdown teams prepared. No client was configured.');
  } else if (process.argv[3] === '--personal') {
    const bundle = buildPersonal(process.argv[2]);
    console.log(`${bundle.profiles.length} personal entries, ${bundle.files.length} targets prepared. No client was configured.`);
  } else if (process.argv[3] === '--orca-preview') {
    buildOrcaPreview(process.argv[2]);
    console.log('Orca role preview prepared. No Bot was configured.');
  } else {
    const { profile, files } = build(process.argv[2], process.argv[3]);
    console.log(`${profile}: ${files.length} project paths prepared. No client was configured.`);
  }
}
