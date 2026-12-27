'use strict';

/* 校验 catalog.json 与 4 个官方技能包。
 * 规则对齐 AI学习手账 v29.2 的 skills_runtime.js · validateSkill，
 * 并额外检查目录与技能包的一致性、仓库里是否误放了 APK / 密钥 / 签名文件。
 * 用法：node tools/validate.js
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const READ_SOCKETS = ['records', 'exams', 'knowledge', 'plans', 'write.weekTasks'];
const RESERVED_IDS = ['sprint', 'onepage'];
const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.js', '.css', '.json', '.md', '.txt', '.yml', '.yaml', '.toml',
  '.xml', '.java', '.kt', '.properties', '.gradle', '.ps1', '.bat', '.cmd', '.sh', '.gitignore'
]);
const FORBIDDEN_EXTENSIONS = new Set(['.apk', '.aab', '.p12', '.pfx', '.jks', '.keystore', '.env']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'shots']);

const errors = [];
const warnings = [];
const stats = { skills: 0, readonly: 0, writable: 0, bytes: 0 };

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function checkLimit(value, max, label, where) {
  if (value != null && String(value).length > max) {
    fail(`${where} ${label} 超过 ${max} 个字符（当前 ${String(value).length}）`);
  }
}

function validateSkill(skill, where) {
  if (!skill || typeof skill !== 'object' || Array.isArray(skill)) {
    fail(`${where} 不是技能对象`);
    return null;
  }
  if (skill.schema !== 'learn-skill/v1') {
    fail(`${where} schema 必须是 learn-skill/v1`);
  }

  const id = String(skill.id == null ? '' : skill.id).trim();
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(id)) {
    fail(`${where} id 只能是 2–40 位字母、数字、_ 或 -（当前：${JSON.stringify(skill.id)}）`);
  } else if (RESERVED_IDS.includes(id)) {
    fail(`${where} id 不能使用内置技能保留名：${id}`);
  }

  if (!isNonEmptyString(skill.name)) fail(`${where} 缺少 name`);
  checkLimit(skill.name, 40, 'name', where);
  checkLimit(skill.icon, 6, 'icon', where);
  checkLimit(skill.version, 20, 'version', where);
  checkLimit(skill.author, 30, 'author', where);
  checkLimit(skill.description, 200, 'description', where);

  if (!isNonEmptyString(skill.prompt)) fail(`${where} 缺少 prompt`);
  checkLimit(skill.prompt, 8000, 'prompt', where);
  checkLimit(skill.systemPrompt, 4000, 'systemPrompt', where);

  const sockets = Array.isArray(skill.sockets) ? skill.sockets.map(String) : [];
  if (skill.sockets != null && !Array.isArray(skill.sockets)) fail(`${where} sockets 必须是数组`);
  sockets.forEach((socket) => {
    if (!READ_SOCKETS.includes(socket)) fail(`${where} 不支持的 socket：${socket}`);
  });
  if (new Set(sockets).size !== sockets.length) warn(`${where} sockets 有重复项`);

  let hasWrite = false;
  if (skill.write != null) {
    if (!skill.write || typeof skill.write !== 'object' || Array.isArray(skill.write) || skill.write.target !== 'weekTasks') {
      fail(`${where} write.target 只支持 weekTasks`);
    } else {
      hasWrite = true;
    }
    if (!sockets.includes('write.weekTasks')) fail(`${where} 声明了写入但 sockets 里没有 write.weekTasks`);
  }
  if (skill.write == null && sockets.includes('write.weekTasks')) {
    fail(`${where} sockets 有 write.weekTasks 但没有 write.target`);
  }

  if (skill.inputs != null && !Array.isArray(skill.inputs)) fail(`${where} inputs 必须是数组`);
  const inputs = Array.isArray(skill.inputs) ? skill.inputs : [];
  if (inputs.length > 6) fail(`${where} inputs 最多 6 个（当前 ${inputs.length}）`);
  inputs.forEach((input, index) => {
    const at = `${where} inputs[${index}]`;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      fail(`${at} 不是对象`);
      return;
    }
    if (!['text', 'textarea', 'select'].includes(input.type)) {
      fail(`${at} type 只能是 text / textarea / select`);
    }
    if (input.id != null && !/^[A-Za-z0-9_-]{1,20}$/.test(String(input.id))) {
      fail(`${at} id 只能使用 1–20 位字母、数字、_ 或 -`);
    }
    checkLimit(input.label, 20, 'label', at);
    checkLimit(input.placeholder, 60, 'placeholder', at);
    checkLimit(input.default, 120, 'default', at);
    if (input.type === 'select') {
      if (input.options === 'subjects') {
        /* App 会从当前科目列表生成选项 */
      } else if (!Array.isArray(input.options) || input.options.length === 0) {
        fail(`${at} select 需要 options 数组或字符串 "subjects"`);
      } else {
        if (input.options.length > 20) fail(`${at} options 最多 20 个`);
        input.options.forEach((option, optionIndex) => {
          if (typeof option !== 'string' || !option.trim()) fail(`${at}.options[${optionIndex}] 必须是非空字符串`);
        });
      }
    }
  });

  return { id, sockets, hasWrite, inputs };
}

function validateCatalogEntry(entry, index) {
  const at = `skills[${index}]`;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    fail(`${at} 不是对象`);
    return null;
  }
  if (!isNonEmptyString(entry.id)) fail(`${at} 缺少 id`);
  if (!isNonEmptyString(entry.name)) fail(`${at} 缺少 name`);
  if (!isNonEmptyString(entry.version)) fail(`${at} 缺少 version`);
  if (!isNonEmptyString(entry.author)) fail(`${at} 缺少 author`);
  if (!isNonEmptyString(entry.description)) fail(`${at} 缺少 description`);
  if (typeof entry.readonly !== 'boolean') fail(`${at} readonly 必须是 true/false`);
  if (!Array.isArray(entry.sockets)) fail(`${at} sockets 必须是数组`);
  if (!Array.isArray(entry.tags)) fail(`${at} tags 必须是数组`);
  if (!isNonEmptyString(entry.package)) fail(`${at} 缺少 package`);
  return entry;
}

function scanRepository() {
  const files = [];
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((dirent) => {
      if (dirent.isDirectory()) {
        if (SKIP_DIRS.has(dirent.name)) return;
        walk(path.join(dir, dirent.name));
      } else if (dirent.isFile()) {
        files.push(path.join(dir, dirent.name));
      }
    });
  }
  walk(ROOT);

  const secretPatterns = [
    { name: 'DeepSeek API Key', pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
    { name: '私钥文件内容', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
    { name: 'AWS Access Key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'ima 凭证赋值', pattern: /\bima(?:ClientId|ApiKey)\b\s*[:=]\s*["'][^"']{8,}["']/i },
    { name: 'DeepSeek Key 赋值', pattern: /\bdeepseekKey\b\s*[:=]\s*["'][^"']{8,}["']/i }
  ];

  files.forEach((file) => {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file).toLowerCase();

    if (FORBIDDEN_EXTENSIONS.has(ext) || base === 'signer.key' || base === '.env') {
      fail(`仓库里不允许出现敏感/安装包文件：${rel}`);
    }

    if (!TEXT_EXTENSIONS.has(ext) && base !== '.gitignore' && base !== '.nojekyll') return;

    const text = fs.readFileSync(file, 'utf8');
    secretPatterns.forEach((check) => {
      if (check.pattern.test(text)) fail(`${rel} 疑似包含${check.name}`);
    });

    if (/Bearer\s+[A-Za-z0-9._-]{20,}/.test(text)) fail(`${rel} 疑似包含 Bearer Token`);
  });

  return files.length;
}

function main() {
  const catalogFile = path.join(ROOT, 'catalog.json');
  if (!fs.existsSync(catalogFile)) {
    fail('缺少 catalog.json');
    return finish();
  }
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) fail('缺少 index.html');
  if (!fs.existsSync(path.join(ROOT, 'assets', 'app.js'))) fail('缺少 assets/app.js');
  if (!fs.existsSync(path.join(ROOT, 'assets', 'style.css'))) fail('缺少 assets/style.css');

  let catalog;
  try {
    catalog = readJson(catalogFile);
  } catch (error) {
    fail(`catalog.json 解析失败：${error.message}`);
    return finish();
  }

  if (catalog.schema !== 'learn-skill-catalog/v1') fail('catalog.json schema 必须是 learn-skill-catalog/v1');
  if (!isNonEmptyString(catalog.updatedAt)) fail('catalog.json 缺少 updatedAt');
  if (!Array.isArray(catalog.skills)) {
    fail('catalog.json skills 必须是数组');
    return finish();
  }
  if (catalog.skills.length === 0) fail('catalog.json skills 不能为空');

  const seenIds = new Set();

  catalog.skills.forEach((rawEntry, index) => {
    const entry = validateCatalogEntry(rawEntry, index);
    if (!entry) return;
    const at = `skills[${index}] (${entry.id || '无 id'})`;
    if (seenIds.has(entry.id)) fail(`${at} id 重复`);
    seenIds.add(entry.id);

    if (!Array.isArray(entry.sockets)) return;
    if (!isNonEmptyString(entry.package)) return;
    const packagePath = String(entry.package);
    if (/^[a-z][a-z0-9+.-]*:/i.test(packagePath) || packagePath.startsWith('//') || packagePath.includes('..')) {
      fail(`${at} package 必须是仓库内的相对路径（当前：${packagePath}）`);
      return;
    }
    if (!packagePath.endsWith('.learnskill.json')) fail(`${at} package 扩展名应为 .learnskill.json`);

    const packageFile = path.join(ROOT, packagePath);
    if (!fs.existsSync(packageFile)) {
      fail(`${at} 技能包文件不存在：${packagePath}`);
      return;
    }

    let packageJson;
    try {
      packageJson = readJson(packageFile);
    } catch (error) {
      fail(`${packagePath} 解析失败：${error.message}`);
      return;
    }
    if (packageJson.format !== 'learnskill-package/v1') {
      fail(`${packagePath} format 必须是 learnskill-package/v1`);
    }
    if (!packageJson.skill) {
      fail(`${packagePath} 缺少 skill 字段`);
      return;
    }

    const skill = packageJson.skill;
    const checked = validateSkill(skill, `${packagePath} skill`);
    if (!checked) return;

    if (skill.id !== entry.id) fail(`${at} catalog id 与技能包 id 不一致（${entry.id} vs ${skill.id}）`);
    const fields = [
      ['name', 'name'],
      ['icon', 'icon'],
      ['version', 'version'],
      ['author', 'author'],
      ['description', 'description']
    ];
    fields.forEach(([catalogField, skillField]) => {
      if (String(entry[catalogField] == null ? '' : entry[catalogField]) !== String(skill[skillField] == null ? '' : skill[skillField])) {
        fail(`${at} catalog.${catalogField} 与技能包 ${skillField} 不一致`);
      }
    });
    if (JSON.stringify(entry.sockets) !== JSON.stringify(checked.sockets)) {
      fail(`${at} catalog.sockets 与技能包 sockets 不一致`);
    }
    if (entry.readonly !== !checked.hasWrite) {
      fail(`${at} catalog.readonly=${entry.readonly} 与技能包写入能力不一致（应为 ${!checked.hasWrite}）`);
    }
    if (path.basename(packagePath) !== `${entry.id}.learnskill.json`) {
      warn(`${at} package 文件名不是 ${entry.id}.learnskill.json`);
    }
    if (!isNonEmptyString(entry.icon)) warn(`${at} 缺少 icon，页面会用默认图标`);

    stats.skills += 1;
    if (entry.readonly) stats.readonly += 1;
    else stats.writable += 1;
    stats.bytes += fs.statSync(packageFile).size;

    const hash = crypto.createHash('sha256').update(fs.readFileSync(packageFile)).digest('hex').slice(0, 16);
    console.log(`  ✓ ${entry.id.padEnd(12)} ${entry.name} · v${entry.version} · ${entry.readonly ? '只读' : '可写'} · ${entry.package} (sha256 ${hash}…)`);
  });

  const totalFiles = scanRepository();
  console.log(`  ✓ 安全扫描：${totalFiles} 个文件，未发现 APK / 密钥 / 签名文件`);
  return finish();
}

function finish() {
  console.log('');
  if (warnings.length) {
    console.log('警告：');
    warnings.forEach((message) => console.log('  ! ' + message));
  }
  if (errors.length) {
    console.error(`失败：${errors.length} 个错误`);
    errors.forEach((message) => console.error('  ✗ ' + message));
    process.exitCode = 1;
    return;
  }
  console.log(`通过：${stats.skills} 个技能（只读 ${stats.readonly} · 可写 ${stats.writable}），技能包合计 ${stats.bytes} 字节，${warnings.length} 个警告。`);
}

main();
