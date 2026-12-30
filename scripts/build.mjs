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
    '下列文件属于脚本目录或采用非 Markdown 格式。安装者只处理选定范围内的文件。导入不运行脚本，执行脚本须另行授权。\n\n' +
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

function roleTitle(role) {
  const title = role.title ?? role.defaultName;
  return role.callName ? `${role.callName}（${title}）` : title;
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
    ? '各岗位只评方案时不改文件、不运行工程或测试。实施和运行检查分别需要明确授权。缺少执行权限时，报告注明引用的版本、结果来源和未直接验证的部分。禁止提交、发布或外发。'
    : `本次仅评方案。参与者可使用已授权的只读工具查阅${personal ? '本项目、岗位资料和所选技能的附件' : '本项目文件、岗位资料及所选技能的正文和附件'}，包括只读取本地文件的命令。禁止写入、运行工程或测试、安装依赖、联网或调用外部服务。用户的额外限制同样有效，缺少依据的事项标为未核实。`;
  const title = roleTitle(lead);
  const direct = lead.callName ? `或点名「${lead.callName}」` : '';
  const entry = `仅当用户明确要求「${profile.when}」${direct}，且当前为独立根会话时，才由 ${title} 协调。受委派的实例向委派方报告，不另行组队。
${roster ? `本场景的可选岗位为${roster}。` : '当前仅有负责人，不发起委派。'}
协调器仅在确需委派时调用当前客户端的原生委派工具。岗位未加载时，协调器暂停该项委派，不得让通用代理代替指定岗位。
${limit}

${job(lead, profile.mode)}

${coordination(profile)}`;
  add('entry.md', 'AGENTS.md', shared,
    `\n<!-- agent-squad ${profile.id} begin -->\n以下规则仅适用于用户在独立根会话中指定本队${direct}的请求。其他任务和受委派岗位不适用本段。\n${entry}\n<!-- agent-squad ${profile.id} end -->\n`);

  for (const role of [lead, ...specialists]) {
    const main = role === lead;
    const writer = delivery && role.mayEdit === true;
    const scope = !writer ? '该岗位全程只读。' : personal ? '该岗位仅可修改用户或委派方明确授权的本岗文件。' : '该岗位仅可修改委派任务明确列出的本岗文件。';
    const reply = personal
      ? '用户直接点名时，该岗位独立答复并接受追问。受委派时只向委派方报告。'
      : '受委派的岗位只向委派方报告。';
    const roleLimit = main
      ? '该岗位仅提供只读咨询。只评方案时不改文件、不运行工程或测试。不得提交、发布或外发。实施由获得相应授权的主会话处理。'
      : limit + scope;
    const solo = `当前岗位为「${roleTitle(role)}」。${roleLimit}

${job(role, profile.mode)}

${reply}该岗位不转派任务，不对本人产出作独立审查。收到暂停要求后立即停止。`;
    const body = main ? entry : solo;
    const description = delivery ? role.purpose : `${role.title ?? role.defaultName}负责${team.name}的方案${main ? '协调' : '评审'}。`;
    // Keep the installation key and Claude ID stable across upgrades.
    const key = nativeName(role);
    const agent = {
      name: role.callName ?? key,
      description: role.callName ? `${role.callName}（${key}）。${description}` : description,
      body,
    };
    if (!main || personal) {
      // A named lead as a Codex child only advises. The root skill owns team delegation.
      add(`codex/${key}.toml`, `.codex/agents/${key}.toml`, ['codex'], codex({
        ...agent, body: solo,
        description: main && role.callName ? `${title}，岗位标识 ${key}。仅供单岗咨询，不组织小队。` : agent.description,
      }));
    }
    const claudeTools = main ? (roster ? `Agent(${specialists.map(nativeName).join(', ')}), Read, SendMessage` : 'Read')
      : writer ? 'Read, Skill, Edit, Write' : 'Read, Skill';
    const agTools = main ? (roster ? 'read_file, invoke_subagent, send_message' : 'read_file')
      : writer ? 'read_file, send_message, edit_file, write_file' : 'read_file, send_message';
    // A personal entry runs in the root conversation. A Claude lead file would also
    // advertise it for delegation by other agents, unlike a main-only Antigravity role.
    if (!personal || !main) {
      const cc = personal ? { ...agent, body: body + '\n个人技能位于 ~/.claude/skills。附件的相对路径以所选技能目录为基准。无法读取时，该岗位标明未核对项。' } : agent;
      add(`claude/${key}.md`, `.claude/agents/${key}.md`, ['claude'],
        markdown({ ...cc, name: key }, `tools: ${claudeTools}`));
    }
    add(`antigravity/${key}.md`, `.agents/agents/${key}.md`, ['antigravity'],
      markdown(agent, `mainAgent: ${main || personal}\nsubagent: ${!main}\ntools: [${agTools}]\ncommandExecutionPolicy: "off"`));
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
  return { bundle, sources, entry, lead };
}

// Plain documents for hosts with no known role format. No client paths or implicit grants.
export function buildPortable(destination, squadId) {
  const manifest = loadManifest(squadId);
  const sources = new Map();
  const index = [`# Agent Squad · ${manifest.version}`,
    '当前应用仅加载用户指定的团队文档及相关材料。工作范围取决于用户的需求、授权和验收条件。'];
  for (const profile of manifest.profiles) {
    const { team, lead, specialists } = selectTeam(manifest, profile.id);
    const file = `teams/${profile.id}.md`;
    const plan = profile.mode === 'plan';
    index.push(`- [${team.name}](${file}) · ${roleTitle(lead)} · ${profile.when}（${plan ? '只评方案' : '可授权实施'}）`);
    const sections = [
      `# ${team.name} · ${profile.id} · ${manifest.version}`,
      `本场景由 ${roleTitle(lead)} 负责，适用于「${profile.when}」。${plan ? '只做方案。禁止写入、运行工程或测试、联网和安装。' :
        '实施和测试分别需要授权。仅在指定范围工作，禁止提交、推送、发布和外发。'}`,
      '根会话负责协调。受委派的实例仅执行指定岗位的任务并向委派方报告。岗位说明不授予工具权限，操作受宿主与项目规则限制。',
      '委派前，协调器核实宿主是否支持指定岗位。无法委派时，协调器说明限制并提供交接材料。独立复核须有其他实例的实际结论，单会话自检不能代替独立复核。',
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
    if (methods.length) sections.push('## 可用方法\n\n参与者按需查阅技能正文和必要附件。资料缺失时标明未核对项。\n\n' + methods.join('\n'));
    for (const role of [lead, ...specialists]) {
      const access = role === lead && !plan ? '主会话协调' : !plan && role.mayEdit ? '仅改明确授权的文件' : '只读';
      sections.push(`## ${roleTitle(role)} · ${access}\n\n${job(role, profile.mode)}`);
    }
    sources.set(file, sections.join('\n\n') + '\n');
  }
  index.push('仅支持附件的应用需要团队文档及其引用的技能正文和清单。此方式无需写入应用配置。升级时使用新版目录，停用时解除引用，保留个人修改。');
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
    const { bundle, sources: rendered, entry, lead } = renderProfile(manifest, id, true);
    const name = `squad-${id}`;
    const direct = lead.callName && bundle.mode === 'delivery' ? `或指定 ${lead.callName} 在主会话直接处理短任务` : '';
    const description = `适用于用户明确请求「${bundle.when}」${direct}的情况。由 ${roleTitle(lead)}在根会话协调，单独咨询或已受委派时不组队。`;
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
