import {
  validateSkill, makePackage, encodeSkillCode, LIMITS
} from '../shared/skill-rules.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const OFFICIAL_BASE = 'https://delightful-marzipan-86e849.netlify.app';
const TEMPLATES = {
  diag: {
    id: 'my_diag', name: '我的错题诊断', icon: '🩺', version: '1.0.0', author: '社区作者',
    description: '从我的错题和考试里找出最该先解决的问题，再给 3 条今天能做的动作。',
    tags: '错题,诊断,复盘', minAppVersion: '', sockets: ['records', 'exams'], write: false,
    inputs: [{ label: '想重点看什么', type: 'text', placeholder: '如 极限 / 线代 / 计算', default: '', required: false, optionsText: '' }],
    systemPrompt: '你是学习诊断教练，只根据给出的数据说话，不编造。',
    prompt: '【我的错题与考试】{{data}}\n【我想重点看】{{inputs}}\n请用 2-3 条指出我最该先解决的问题，再给 3 条今天能做的具体动作；每条一句话，不要空话。'
  },
  today: {
    id: 'my_today', name: '我的今日行动', icon: '✅', version: '1.0.0', author: '社区作者',
    description: '根据错题、知识点、本周任务和考试，给今天排出 3 件最值得做的事。',
    tags: '计划,今日行动', minAppVersion: '', sockets: ['records', 'knowledge', 'plans', 'exams'], write: false,
    inputs: [{ label: '今天有多少时间', type: 'select', options: ['20 分钟', '40 分钟', '60 分钟'], default: '40 分钟', required: false, optionsText: '20 分钟, 40 分钟, 60 分钟' }],
    systemPrompt: '你是务实的教练，只根据给出的数据排今天的事，不编造。',
    prompt: '【本机学习数据】{{data}}\n【今天可投入】{{inputs}}\n请安排今天最值得做的 3 件事，按先后顺序，每件写清做什么、做多少；不要超过我有的时间。'
  },
  english: {
    id: 'my_english', name: '我的英语句子检查', icon: '✍️', version: '1.0.0', author: '社区作者',
    description: '输入一句英文，检查语法、给出修改和更自然的说法。',
    tags: '英语,语法,写作', minAppVersion: '', sockets: [], write: false,
    inputs: [{ label: '英文句子', type: 'textarea', placeholder: '粘贴一句你写的英文', default: '', required: true, optionsText: '' }],
    systemPrompt: '你是耐心、准确的英语老师，用中文解释。',
    prompt: '检查下面句子的语法和表达：先给改好的版本，再用中文说 2-3 个问题，最后给 1 个更自然的说法。\n句子：{{inputs}}'
  },
  error: {
    id: 'my_error', name: '我的报错解释', icon: '🐞', version: '1.0.0', author: '社区作者',
    description: '输入 Java/Python 报错或一小段代码，用人话解释并给最小修改。',
    tags: '编程,Java,Python,报错', minAppVersion: '', sockets: [], write: false,
    inputs: [{ label: '报错或代码', type: 'textarea', placeholder: '粘贴报错信息或代码', default: '', required: true, optionsText: '' }],
    systemPrompt: '你是编程入门老师，用大白话解释，不要假设我不知道。',
    prompt: '下面是我学 Java/Python 时的报错或代码：\n{{inputs}}\n请先用大白话解释发生了什么，再给最小修改，最后说怎么验证修好了。'
  },
  weekplan: {
    id: 'my_week_plan', name: '我的周计划', icon: '🗓️', version: '1.0.0', author: '社区作者',
    description: '根据错题写一份本周任务（写入前确认）。',
    tags: '计划,周计划', minAppVersion: '30.0.0', sockets: ['records', 'exams', 'knowledge', 'write.weekTasks'], write: true,
    inputs: [{ label: '给自己几天', type: 'text', placeholder: '如 5', default: '5', required: false, optionsText: '' }],
    systemPrompt: '你是学习教练，只根据给出的数据排计划，不要编造。',
    prompt: '【错题与考试数据】{{data}}\n【输入】{{inputs}}\n请排一份可执行的本周任务，每天 2 条以内。'
  },
  blank: {
    id: 'my_skill', name: '我的技能', icon: '🧩', version: '1.0.0', author: '社区作者',
    description: '', tags: '', minAppVersion: '', sockets: [], write: false, inputs: [],
    systemPrompt: '你是学习教练，只根据给出的数据回答，不要编造。',
    prompt: '【我的数据】{{data}}\n【我的输入】{{inputs}}\n请给出 3 条今天能执行的建议，每条一句话。'
  }
};

let state = { inputs: [], last: null, timer: null };

function defaultBase() {
  return (location.protocol === 'http:' || location.protocol === 'https:') ? location.origin : OFFICIAL_BASE;
}

function syncInputsFromDom() {
  const rows = document.querySelectorAll('#inputs .input-row');
  rows.forEach((row, i) => {
    const obj = state.inputs[i] || {};
    row.querySelectorAll('[data-k]').forEach((field) => {
      const k = field.dataset.k;
      obj[k] = field.type === 'checkbox' ? field.checked : field.value;
    });
    state.inputs[i] = obj;
  });
}

function inputRowHtml(x, i) {
  return '<div class="input-row" data-i="' + i + '">' +
    '<div class="input-head"><span>输入 ' + (i + 1) + '</span><button class="btn btn-ghost btn-sm" type="button" data-remove="' + i + '">删除</button></div>' +
    '<div class="form-grid">' +
    '<label>标签（给用户看）<input type="text" data-k="label" maxlength="20" value="' + esc(x.label || '') + '" placeholder="如 想重点看什么"></label>' +
    '<label>类型<select data-k="type">' +
    ['text', 'textarea', 'select'].map((t) => '<option value="' + t + '"' + ((x.type || 'text') === t ? ' selected' : '') + '>' + ({ text: '单行文本', textarea: '多行文本', select: '下拉选择' }[t]) + '</option>').join('') +
    '</select></label>' +
    '<label>占位提示<input type="text" data-k="placeholder" maxlength="60" value="' + esc(x.placeholder || '') + '"></label>' +
    '<label>默认值<input type="text" data-k="default" maxlength="120" value="' + esc(x.default || '') + '"></label>' +
    '<label class="span2">选项（仅下拉用：subjects 或逗号分隔）<input type="text" data-k="optionsText" value="' + esc(x.optionsText || (Array.isArray(x.options) ? x.options.join(', ') : (x.options || ''))) + '" placeholder="subjects 或 20 分钟, 40 分钟"></label>' +
    '<label class="check"><input type="checkbox" data-k="required"' + (x.required ? ' checked' : '') + '> 必填</label>' +
    '</div></div>';
}

function renderInputs() {
  const box = $('inputs');
  if (!state.inputs.length) {
    box.innerHTML = '<p class="creator-note">没有输入项；技能运行时只读数据、不需要用户填写。</p>';
    return;
  }
  box.innerHTML = state.inputs.map(inputRowHtml).join('');
}

function setCheck(id, on) { const el = $(id); if (el) el.checked = !!on; }

function loadTemplate(key) {
  const t = TEMPLATES[key] || TEMPLATES.blank;
  $('c-id').value = t.id || 'my_skill';
  $('c-name').value = t.name || '';
  $('c-icon').value = t.icon || '🧩';
  $('c-version').value = t.version || '1.0.0';
  $('c-author').value = t.author || '社区作者';
  $('c-tags').value = t.tags || '';
  $('c-min').value = t.minAppVersion || '';
  $('c-desc').value = t.description || '';
  $('c-system').value = t.systemPrompt || '';
  $('c-prompt').value = t.prompt || '';
  setCheck('perm-records', (t.sockets || []).indexOf('records') >= 0);
  setCheck('perm-exams', (t.sockets || []).indexOf('exams') >= 0);
  setCheck('perm-knowledge', (t.sockets || []).indexOf('knowledge') >= 0);
  setCheck('perm-plans', (t.sockets || []).indexOf('plans') >= 0);
  setCheck('perm-write', !!t.write);
  state.inputs = (t.inputs || []).map((x) => Object.assign({}, x));
  renderInputs();
  schedule(0);
}

function buildSkill() {
  const sockets = [];
  if ($('perm-records').checked) sockets.push('records');
  if ($('perm-exams').checked) sockets.push('exams');
  if ($('perm-knowledge').checked) sockets.push('knowledge');
  if ($('perm-plans').checked) sockets.push('plans');
  const write = $('perm-write').checked;
  if (write) sockets.push('write.weekTasks');
  const inputs = state.inputs.map((x) => {
    const out = {
      label: x.label || '',
      type: x.type || 'text',
      placeholder: x.placeholder || '',
      default: x.default == null ? '' : String(x.default),
      required: !!x.required
    };
    if (out.type === 'select') {
      const raw = String(x.optionsText || '').trim();
      if (raw === 'subjects') out.options = 'subjects';
      else if (raw) out.options = raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
    }
    return out;
  });
  const obj = {
    schema: 'learn-skill/v1',
    id: $('c-id').value.trim(),
    name: $('c-name').value.trim(),
    icon: $('c-icon').value.trim() || '🧩',
    version: $('c-version').value.trim() || '1.0.0',
    author: $('c-author').value.trim() || '未署名',
    description: $('c-desc').value.trim(),
    sockets: sockets,
    inputs: inputs,
    systemPrompt: $('c-system').value,
    prompt: $('c-prompt').value.trim(),
    minAppVersion: $('c-min').value.trim()
  };
  if (write) obj.write = { target: 'weekTasks' };
  return obj;
}

function baseUrl() {
  return ($('c-base').value || defaultBase()).trim().replace(/\/+$/, '');
}

function installLink(skill) {
  return baseUrl() + '/skills/' + skill.id + '.learnskill.json';
}

function tagsFromForm() {
  return $('c-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
}

function setActions(enabled) {
  ['btn-download', 'btn-code', 'btn-link', 'btn-catalog', 'btn-install'].forEach((id) => { $(id).disabled = !enabled; });
}

function validateNow() {
  syncInputsFromDom();
  const raw = buildSkill();
  const r = validateSkill(raw);
  const errors = r.errors || [];
  const box = $('errors');
  if (errors.length) {
    box.hidden = false;
    box.innerHTML = '请先修这些问题：<br>' + errors.map((e) => '• ' + esc(e)).join('<br>');
    $('status').textContent = '有 ' + errors.length + ' 个问题，先改。';
    $('status').className = 'creator-status bad';
    setActions(false);
    $('preview').textContent = JSON.stringify(raw, null, 2);
    $('catalog-preview').textContent = '—';
    $('link-preview').textContent = '—';
    state.last = null;
    return;
  }
  box.hidden = true;
  const skill = r.skill;
  const pkg = makePackage(skill, 0);
  const meta = { tags: tagsFromForm() };
  $('preview').textContent = JSON.stringify(pkg, null, 2);
  $('catalog-preview').textContent = JSON.stringify(meta, null, 2);
  $('link-preview').textContent = installLink(skill);
  let note = '通过：可以下载技能包或复制安装码。';
  if (skill.id.indexOf('lib_') === 0) note += '（注意 lib_ 是官方 id，可能覆盖官方技能）';
  $('status').textContent = note;
  $('status').className = 'creator-status ok';
  state.last = { skill, pkg, meta };
  setActions(true);
}

function schedule(ms) {
  clearTimeout(state.timer);
  state.timer = setTimeout(validateNow, ms == null ? 180 : ms);
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { }
  }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'copy-helper';
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast'); if (!el) return;
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}


function safeName(skill) {
  return String(skill.name || skill.id || 'skill').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 30) || 'skill';
}

function downloadPackage() {
  if (!state.last) return;
  const text = JSON.stringify(state.last.pkg, null, 2) + '\n';
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = safeName(state.last.skill) + '.learnskill.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已下载：' + a.download);
}

function bind() {
  ['c-id', 'c-name', 'c-icon', 'c-version', 'c-author', 'c-tags', 'c-min', 'c-desc', 'c-system', 'c-prompt', 'c-base'].forEach((id) => {
    $(id).addEventListener('input', () => schedule());
  });
  ['perm-records', 'perm-exams', 'perm-knowledge', 'perm-plans', 'perm-write'].forEach((id) => {
    $(id).addEventListener('change', () => schedule(0));
  });
  $('inputs').addEventListener('input', (e) => {
    const row = e.target.closest('.input-row');
    if (!row) return;
    const i = Number(row.dataset.i); const k = e.target.dataset.k;
    if (k && state.inputs[i]) { state.inputs[i][k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; }
    schedule();
  });
  $('inputs').addEventListener('change', (e) => {
    const row = e.target.closest('.input-row'); if (!row) return;
    const i = Number(row.dataset.i); const k = e.target.dataset.k;
    if (k && state.inputs[i]) { state.inputs[i][k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; }
    schedule(0);
  });
  $('inputs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]'); if (!btn) return;
    syncInputsFromDom();
    state.inputs.splice(Number(btn.dataset.remove), 1);
    renderInputs(); schedule(0);
  });
  $('add-input').addEventListener('click', () => {
    syncInputsFromDom();
    if (state.inputs.length >= LIMITS.inputsMax) { toast('最多 ' + LIMITS.inputsMax + ' 个输入项'); return; }
    state.inputs.push({ label: '补充说明', type: 'text', placeholder: '', default: '', required: false, optionsText: '' });
    renderInputs(); schedule(0);
  });
  $('templates').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-template]'); if (!btn) return;
    loadTemplate(btn.dataset.template);
    toast('已填入模板：' + btn.textContent);
  });
  $('btn-download').addEventListener('click', downloadPackage);
  $('btn-code').addEventListener('click', async () => {
    if (!state.last) return;
    const code = encodeSkillCode(state.last.pkg);
    const ok = await copyText(code);
    toast(ok ? '已复制安装码；发给别人，对方在「我的技能」粘贴即可' : '复制失败，请检查浏览器剪贴板权限');
  });
  $('btn-link').addEventListener('click', async () => {
    if (!state.last) return;
    const link = installLink(state.last.skill);
    const ok = await copyText(link);
    toast(ok ? '已复制安装链接；先确保技能包已放到 site/skills/ 并部署' : '复制失败，请手动复制下方链接');
  });
  $('btn-catalog').addEventListener('click', async () => {
    if (!state.last) return;
    const ok = await copyText(JSON.stringify({ tags: tagsFromForm() }, null, 2));
    toast(ok ? '已复制 meta 标签；保存为 site/meta/技能id.json，再运行 build-catalog' : '复制失败');
  });
  $('btn-install').addEventListener('click', async () => {
    if (!state.last) return;
    const s = state.last.skill;
    const text = '在 AI 学习手账中安装「' + s.name + '」：\n1. 打开 App → AI 助手 → 🧩 技能库 → 我的技能\n2. 粘贴安装码（或安装链接）→ 点「安装」\n3. 同一个 id 再导入即更新；最多 6 个技能';
    const ok = await copyText(text);
    toast(ok ? '已复制安装说明' : '复制失败');
  });
  $('c-base').value = defaultBase();
  loadTemplate('diag');
}

bind();
