// Maintainer build only. Never reads a user mapping or writes to a client.
import assert from 'node:assert/strict';
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ROOT, read, content, skillFiles, checkSkillHeader, loadManifest, selectTeam, nativeName, job, coordination, orcaRoles, orcaSoul } from './definitions.mjs';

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

// Disclose non-document files without guessing which languages an app can run.
function importGuide(text, sources) {
  const review = [...sources.keys()].filter(file =>
    /^(?:payload\/[^/]+\/)?skills\//.test(file) && (!file.endsWith('.md') || file.includes('/scripts/')));
  if (!review.length) return text;
  return text + '\n## 导入前核对技能脚本和其他附件\n\n' +
    '下面列出包内脚本目录及非 Markdown 文件。只处理所选团队和客户端的文件。导入时不运行脚本，执行须另行授权。\n\n' +
    review.map(file => '- ' + JSON.stringify(file)).join('\n') + '\n';
}

// Compatibility artifacts only. No local mapping, account, user name override or live Bot.
export function buildOrcaPreview(destination, squadId) {
  const manifest = loadManifest(squadId);
  const sources = new Map();
  for (const role of orcaRoles(manifest)) {
    const { slug, squad, defaultName, aliases = [], kind, purpose, recommendedSkills = [] } = role;
    sources.set(`roles/${slug}/role.json`, json({ slug, squad, defaultName, aliases, kind, purpose, recommendedSkills }));
    sources.set(`roles/${slug}/SOUL.md`, orcaSoul(manifest, role));
    const memory = `${role.path}/memory/engineering-principles.md`;
    if (fs.existsSync(path.join(ROOT, memory))) sources.set(`roles/${slug}/memory/engineering-principles.md`, read(memory));
  }
  assert.ok(sources.size, 'No selected squad has an Orca adapter');
  writeOutput(destination, sources);
}

function renderProfile(manifest, id, personal = false) {
  assert.ok(id ?? manifest.defaultProfile, 'Choose a profile ID when a squad has multiple profiles');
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
    ? '遵守用户授权。只评方案时不改文件、不运行工程或测试。仅在明确授权后按范围实施或运行检查。不能运行测试时，只核对同版回执并注明未亲自执行。禁止提交、发布或外发。'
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
    const scope = !writer ? '全程只读。' : personal ? '仅改用户或委派方明确授权的本岗文件。' : '仅改派单明确列出的本岗文件。';
    const reply = personal
      ? '用户直接点名时独立答复并接受追问。受委派时只向委派人回报。'
      : '只向委派人回报。';
    const solo = `你是${role.title ?? role.defaultName}。${limit}${scope}
${job(role, profile.mode)}
${reply}不转派，不审自己的成果。收到暂停要求立即停止。`;
    const body = main ? entry : solo;
    const description = delivery ? role.purpose : `${role.title ?? role.defaultName}，负责${team.name}的方案${main ? '协调' : '评审'}。`;
    const agent = { name: nativeName(role), description, body };
    if (!main || personal) {
      // A named lead as a Codex child only advises. The root skill owns team delegation.
      add(`codex/${agent.name}.toml`, `.codex/agents/${agent.name}.toml`, ['codex'], codex({ ...agent, body: solo }));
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
    const agRole = personal && main
      ? { ...agent, body: `单独咨询时，你是${title}，直接答复，不派单。用户明确要求组队时按下列约定执行。\n${entry}` }
      : agent;
    add(`antigravity/${agent.name}.md`, `.agents/agents/${agent.name}.md`, ['antigravity'],
      markdown(agRole, `mainAgent: ${main || personal}\nsubagent: ${!main}\ntools: [${agTools}]\ncommandExecutionPolicy: "off"`));
  }

  for (const name of profile.coreSkills ?? []) {
    const skill = manifest.skills.find(s => s.name === name);
    for (const file of skillFiles(skill)) {
      const source = `skills/${name}/${file}`;
      const bytes = read(`${skill.path}/${file}`, null);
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
export function buildPortable(destination, squadId) {
  const manifest = loadManifest(squadId);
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
      methods.push(`- [${name}](../skills/${name}/SKILL.md)` + (skill.description ? ` · ${skill.description}` : ''));
      for (const rel of skillFiles(skill)) {
        sources.set(`skills/${name}/${rel}`, read(`${skill.path}/${rel}`, null));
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
  sources.set('IMPORT.md', importGuide(index.join('\n\n') + '\n', sources));
  writeOutput(destination, sources);
}

export function build(destination, id, squadId) {
  const { bundle, sources } = renderProfile(loadManifest(squadId), id);
  sources.set('IMPORT.md', importGuide(read('PROJECT.md'), sources));
  // Write the manifest last. An interrupted output cannot be imported.
  sources.set('bundle.json', json(bundle));
  writeOutput(destination, sources);
  return bundle;
}

// These are static materials, never client targets. The leading LF belongs to the fragment.
export function renderOptionalRules(sources) {
  const file = 'rules/chrome-testing.md';
  const raw = read(file, null);
  assert.ok(isUtf8(raw) && !raw.includes(13), `Expected UTF-8 with LF in ${file}`);
  const body = content(file);
  assert.equal(body, raw.toString().trim(), `Source changed while reading ${file}`);
  assert.doesNotMatch(body, /^---|<!--\s*agent-squad\b|rule:chrome-testing\b/i, `Unexpected frontmatter or marker in ${file}`);

  const description = 'macOS 自动化测试启动 Chrome/Chromium 时使用 mock keychain 与独立可丢弃测试资料目录。';
  const fragment = `\n<!-- agent-squad rule:chrome-testing begin -->\n${body}\n<!-- agent-squad rule:chrome-testing end -->\n`;
  const header = `---\ntrigger: always_on\ndescription: ${JSON.stringify(description)}\n---\n`;
  function material(kind, text) {
    const source = `payload/rules/chrome-testing.${kind}.md`;
    sources.set(source, text);
    return { source, sha256: createHash('sha256').update(text).digest('hex') };
  }
  return [{ id: 'chrome-testing', description, materials: {
    fragment: material('fragment', fragment),
    antigravity: material('antigravity', header + fragment),
  } }];
}

// Personal bundles contain only portable files. Installation is a separate, authorized step.
export function buildPersonal(destination, squadId) {
  const manifest = loadManifest(squadId);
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
  for (const { id, personal } of manifest.profiles) {
    if (personal === false) continue;
    const { bundle, sources: rendered, entry } = renderProfile(manifest, id, true);
    const name = `squad-${id}`;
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
  assert.ok(profiles.length, 'No personal profiles selected');
  const bundle = {
    scope: 'personal', status: releaseStatus(manifest), sourceVersion: manifest.version,
    // Skill content has one home. Targets still describe the client's discovery paths.
    skillRoot: '.agent-squad/skills', profiles, files: [...targets.values()],
    optionalRules: renderOptionalRules(sources),
  };
  sources.set('IMPORT.md', importGuide(read('PERSONAL.md'), sources));
  sources.set('bundle.json', json(bundle));
  writeOutput(destination, sources);
  return bundle;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    squad: { type: 'string' }, personal: { type: 'boolean' }, portable: { type: 'boolean' }, 'orca-preview': { type: 'boolean' },
  } });
  const [destination, id] = positionals;
  assert.ok(destination && positionals.length + [values.personal, values.portable, values['orca-preview']].filter(Boolean).length <= 2,
    'Usage: node scripts/build.mjs <new-directory> [profile-id|--personal|--portable|--orca-preview] [--squad <id>]');
  if (values.portable) {
    buildPortable(destination, values.squad);
    console.log('Portable Markdown teams prepared. No client was configured.');
  } else if (values.personal) {
    const bundle = buildPersonal(destination, values.squad);
    console.log(`${bundle.profiles.length} personal entries, ${bundle.files.length} targets prepared. No client was configured.`);
  } else if (values['orca-preview']) {
    buildOrcaPreview(destination, values.squad);
    console.log('Orca role preview prepared. No Bot was configured.');
  } else {
    const { profile, files } = build(destination, id, values.squad);
    console.log(`${profile}: ${files.length} project paths prepared. No client was configured.`);
  }
}
