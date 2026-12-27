/* AI 学习手账 · 技能规则（浏览器 creator 与 Node 校验脚本共用）
 * 与 App v29.5 的 skills_runtime.js validateSkill 保持同一套限制。
 * 纯 ESM，无依赖，不执行技能内容。 */

export const SKILL_SCHEMA = 'learn-skill/v1';
export const PACKAGE_FORMAT = 'learnskill-package/v1';
export const CATALOG_SCHEMA = 'learn-skill-catalog/v1';
export const ALLOWED_SOCKETS = ['records', 'exams', 'knowledge', 'plans', 'write.weekTasks'];
export const RESERVED_IDS = ['sprint', 'onepage'];
export const LIMITS = {
  idMin: 2, idMax: 40,
  nameMax: 40, iconMax: 6, versionMax: 20, authorMax: 30, descMax: 200,
  promptMax: 8000, systemPromptMax: 4000,
  inputsMax: 6, inputLabelMax: 20, inputPlaceholderMax: 60, inputDefaultMax: 120, inputOptionsMax: 20,
  skillsMax: 6
};

function str(v) { return String(v == null ? '' : v); }
function trim(v) { return str(v).trim(); }
function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

export function validateSkill(o) {
  const errors = [];
  function fail(msg) { errors.push(msg); }

  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['不是 JSON 对象'], error: '不是 JSON 对象' };
  if (o.schema !== SKILL_SCHEMA) fail('schema 必须是 ' + SKILL_SCHEMA);

  const id = trim(o.id);
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(id)) fail('id 只能 2–40 位字母/数字/_/-');
  else if (RESERVED_IDS.indexOf(id) >= 0) fail('id 是内置技能保留名：' + id);

  const name = trim(o.name);
  if (!name) fail('缺少 name');
  else if (name.length > LIMITS.nameMax) fail('name 太长（≤' + LIMITS.nameMax + '）');

  const prompt = trim(o.prompt);
  if (!prompt) fail('缺少 prompt');
  else if (prompt.length > LIMITS.promptMax) fail('prompt 太长（≤' + LIMITS.promptMax + '）');

  const minAppVersion = trim(o.minAppVersion);
  if (minAppVersion && (!/^\d+\.\d+(\.\d+)?$/.test(minAppVersion) || minAppVersion.length > 20)) fail('minAppVersion 格式不对（如 29.5.0）');

  const socketsRaw = Array.isArray(o.sockets) ? o.sockets.map(String) : [];
  const bad = socketsRaw.filter(function (x) { return ALLOWED_SOCKETS.indexOf(x) < 0; });
  if (bad.length) fail('不支持的 socket：' + bad.join(', '));
  const sockets = uniq(socketsRaw.filter(function (x) { return ALLOWED_SOCKETS.indexOf(x) >= 0; }));

  let write = null;
  if (o.write != null) {
    if (!o.write || typeof o.write !== 'object' || Array.isArray(o.write) || o.write.target !== 'weekTasks') {
      fail('write.target 只支持 weekTasks');
    } else {
      write = { target: 'weekTasks' };
    }
  }
  if (write && sockets.indexOf('write.weekTasks') < 0) fail('声明写入但 sockets 里没有 write.weekTasks');
  if (!write && sockets.indexOf('write.weekTasks') >= 0) fail('sockets 有 write.weekTasks 但没有 write.target');

  const rawInputs = Array.isArray(o.inputs) ? o.inputs : [];
  if (rawInputs.length > LIMITS.inputsMax) fail('inputs 最多 ' + LIMITS.inputsMax + ' 个');
  const inputs = [];
  rawInputs.slice(0, LIMITS.inputsMax).forEach(function (x, i) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) { fail('inputs[' + i + '] 不是对象'); return; }
    const xid = trim(x.id || ('in' + (i + 1))).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20) || ('in' + (i + 1));
    const type = ['text', 'textarea', 'select'].indexOf(x.type) >= 0 ? x.type : 'text';
    let options = [];
    if (type === 'select') {
      if (x.options === 'subjects') options = 'subjects';
      else if (Array.isArray(x.options)) options = x.options.slice(0, LIMITS.inputOptionsMax).map(String);
      else options = [];
    }
    inputs.push({
      id: xid,
      label: str(x.label || xid).slice(0, LIMITS.inputLabelMax),
      type: type,
      placeholder: str(x.placeholder).slice(0, LIMITS.inputPlaceholderMax),
      default: x.default == null ? '' : String(x.default).slice(0, LIMITS.inputDefaultMax),
      options: options,
      required: !!x.required
    });
  });

  const skill = {
    schema: SKILL_SCHEMA,
    id: id,
    name: name.slice(0, LIMITS.nameMax),
    icon: str(o.icon || '🧩').slice(0, LIMITS.iconMax),
    version: str(o.version || '1.0.0').slice(0, LIMITS.versionMax),
    author: str(o.author || '未署名').slice(0, LIMITS.authorMax),
    description: str(o.description).slice(0, LIMITS.descMax),
    sockets: sockets,
    write: write,
    inputs: inputs,
    systemPrompt: str(o.systemPrompt).slice(0, LIMITS.systemPromptMax),
    prompt: prompt,
    minAppVersion: minAppVersion
  };
  return errors.length ? { ok: false, errors: errors, error: errors[0] } : { ok: true, skill: skill, errors: [] };
}

export function makePackage(skill, exportedAt) {
  return { format: PACKAGE_FORMAT, exportedAt: exportedAt == null ? 0 : exportedAt, skill: skill };
}

export function validatePackageObject(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['不是 JSON 对象'], error: '不是 JSON 对象' };
  if (o.format === PACKAGE_FORMAT && o.skill) {
    const r = validateSkill(o.skill);
    return r.ok ? { ok: true, skill: r.skill, errors: [] } : { ok: false, errors: r.errors, error: r.error };
  }
  const r = validateSkill(o);
  return r.ok ? { ok: true, skill: r.skill, errors: [] } : { ok: false, errors: r.errors, error: r.error };
}

export function validateCatalogEntry(entry) {
  const errors = [];
  if (!entry || typeof entry !== 'object') return { ok: false, errors: ['目录条目不是对象'] };
  const id = trim(entry.id);
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(id)) errors.push('目录条目 id 非法：' + id);
  if (!trim(entry.name)) errors.push('目录条目缺少 name');
  const pkg = trim(entry.package);
  if (!/^skills\/[A-Za-z0-9_-]{2,40}\.learnskill\.json$/.test(pkg)) errors.push('package 必须是 skills/<id>.learnskill.json（相对路径）');
  const ro = entry.readonly;
  if (typeof ro !== 'boolean') errors.push('readonly 必须是 true/false');
  if (entry.version != null && trim(entry.version).length > LIMITS.versionMax) errors.push('version 太长');
  if (!/^[a-f0-9]{64}$/.test(trim(entry.sha256))) errors.push('sha256 必须是 64 位小写十六进制');
  if (!Array.isArray(entry.tags)) errors.push('tags 必须是数组');
  if (entry.minAppVersion != null && trim(entry.minAppVersion) && !/^\d+\.\d+(\.\d+)?$/.test(trim(entry.minAppVersion))) errors.push('minAppVersion 格式不对');
  return { ok: errors.length === 0, errors: errors };
}

export function makeCatalogEntry(skill, tags) {
  const canWrite = !!(skill.write && skill.write.target === 'weekTasks');
  return {
    id: skill.id,
    name: skill.name,
    icon: skill.icon || '🧩',
    version: skill.version || '1.0.0',
    author: skill.author || '未署名',
    description: skill.description || '',
    readonly: !canWrite,
    sockets: Array.isArray(skill.sockets) ? skill.sockets.slice() : [],
    package: 'skills/' + skill.id + '.learnskill.json',
    minAppVersion: skill.minAppVersion || '',
    sha256: '',
    tags: Array.isArray(tags) ? tags.map(String).filter(Boolean) : []
  };
}

export function makeCatalogEntryText(skill, tags) {
  return JSON.stringify(makeCatalogEntry(skill, tags), null, 2);
}

export function encodeBase64Url(text) {
  const bytes = new TextEncoder().encode(String(text));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBase64Url(code) {
  let s = String(code || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  let bin;
  if (typeof atob === 'function') bin = atob(s);
  else bin = Buffer.from(s, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeSkillCode(skillOrPackage) {
  const pkg = (skillOrPackage && skillOrPackage.format === PACKAGE_FORMAT) ? skillOrPackage : makePackage(skillOrPackage, 0);
  return 'LSK1:' + encodeBase64Url(JSON.stringify(pkg));
}

export function decodeSkillCode(code) {
  const raw = String(code || '').trim();
  if (!/^LSK1:/i.test(raw)) throw new Error('不是 LSK1: 开头的技能码');
  const text = decodeBase64Url(raw.slice(5));
  const obj = JSON.parse(text);
  return validatePackageObject(obj);
}
