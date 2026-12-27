/* v28.3 Skill Runtime v1：自定义只读技能（schema learn-skill/v1）
 * 只支持声明式 JSON：读本机数据（错题/考试/知识点/本周任务）→ 调 AI → 显示结果。
 * 不执行任意 JS；不写学习数据；不允许 write socket。 */
(function () {
  'use strict';
  var KEY = 'xz_custom_skills_v1', PREFIX = 'cskill_';
  var pending = {}, seq = 0, current = null, lastText = '', lastPlan = [], pkgSeq = 0, pkgCb = null;
  var PKG_FORMAT = 'learnskill-package/v1';
  var CAT_KEY = 'xz_skill_catalog_url_v1';
  var catUrl = '', remoteSkills = [], remoteLoaded = false, remoteError = '', remoteLoading = false;
  var READ_SOCKETS = ['records', 'exams', 'knowledge', 'plans', 'write.weekTasks'];
  var PREFS_KEY = 'xz_skill_prefs_v1';
  var BUILTIN = [
    { id: 'sprint', name: '考前冲刺', icon: '🎯', version: '1.0.0', description: '读错题/知识点/周报 → 冲刺安排 → 写本周任务', sockets: ['records', 'exams', 'knowledge', 'plans', 'write.weekTasks'], write: true, buttonId: 'aiHubSprint' },
    { id: 'onepage', name: '考前一页纸', icon: '📄', version: '1.0.0', description: '读错题/知识点 → 考前速记清单（只读）', sockets: ['records', 'exams', 'knowledge'], write: false, buttonId: 'aiHubOnePage' }
  ];
  var RESERVED = BUILTIN.map(function (x) { return x.id; });
  /* 技能库：官方声明式技能，一键安装后走同一个只读/受控写入运行时 */
  var LIBRARY = [
    {
      schema: 'learn-skill/v1', id: 'lib_diag', name: '错题诊断', icon: '🩺', version: '1.0.0',
      description: '从错题和考试里找出最该先解决的 2-3 个问题，再给 3 条今天能做的动作。',
      sockets: ['records', 'exams'],
      inputs: [{ id: 'focus', label: '想重点看什么', type: 'text', placeholder: '如 极限 / 线代 / 计算', default: '' }],
      systemPrompt: '你是学习诊断教练，只根据给出的数据说话，不编造。',
      prompt: '【我的错题与考试】{{data}}\n【我想重点看】{{inputs}}\n请用 2-3 条指出我最该先解决的问题，再给 3 条今天能做的具体动作；每条一句话，不要空话。'
    },
    {
      schema: 'learn-skill/v1', id: 'lib_today', name: '今日行动', icon: '✅', version: '1.0.0',
      description: '根据错题、知识点、本周任务和考试，给今天排出 3 件最值得做的事。',
      sockets: ['records', 'knowledge', 'plans', 'exams'],
      inputs: [{ id: 'time', label: '今天有多少时间', type: 'select', options: ['20 分钟', '40 分钟', '60 分钟'], default: '40 分钟' }],
      systemPrompt: '你是务实的教练，只根据给出的数据排今天的事，不编造。',
      prompt: '【本机学习数据】{{data}}\n【今天可投入】{{inputs}}\n请安排今天最值得做的 3 件事，按先后顺序，每件写清做什么、做多少；不要超过我有的时间。'
    },
    {
      schema: 'learn-skill/v1', id: 'lib_english', name: '英语句子检查', icon: '✍️', version: '1.0.0',
      description: '输入一句英文，检查语法、给出修改和更自然的说法。',
      sockets: [],
      inputs: [{ id: 'sentence', label: '英文句子', type: 'textarea', required: true, placeholder: '粘贴一句你写的英文' }],
      systemPrompt: '你是耐心、准确的英语老师，用中文解释。',
      prompt: '检查下面句子的语法和表达：先给改好的版本，再用中文说 2-3 个问题，最后给 1 个更自然的说法。\n句子：{{inputs}}'
    },
    {
      schema: 'learn-skill/v1', id: 'lib_error', name: '报错解释', icon: '🐞', version: '1.0.0',
      description: '输入 Java/Python 报错或一小段代码，让它用人话解释并给最小修改。',
      sockets: [],
      inputs: [{ id: 'detail', label: '报错或代码', type: 'textarea', required: true, placeholder: '粘贴报错信息或代码' }],
      systemPrompt: '你是编程入门老师，用大白话解释，不要假设我不知道。',
      prompt: '下面是我学 Java/Python 时的报错或代码：\n{{inputs}}\n请先用大白话解释发生了什么，再给最小修改，最后说怎么验证修好了。'
    }
  ];
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function isEnabled(id) { return readPrefs()[id] !== false; }
  function setEnabled(id, on) { var p = readPrefs(); p[id] = !!on; try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (e) { } }
  function applyBuiltinPrefs() { BUILTIN.forEach(function (x) { var b = $(x.buttonId); if (b) b.style.display = isEnabled(x.id) ? '' : 'none'; }); }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function readS() { try { return JSON.parse(localStorage.getItem('xz_wrongbook_v1') || '{}') || {}; } catch (e) { return {}; } }
  function readSkills() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveSkills(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 6))); } catch (e) { } }
  function todayKey() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function bridge() { return (typeof window.MathBridge !== 'undefined' && window.MathBridge) ? window.MathBridge : (window.Native || null); }

  function validateSkill(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: '不是 JSON 对象' };
    if (o.schema !== 'learn-skill/v1') return { ok: false, error: 'schema 必须是 learn-skill/v1' };
    var id = String(o.id || '').trim(); if (!/^[A-Za-z0-9_-]{2,40}$/.test(id)) return { ok: false, error: 'id 只能 2–40 位字母/数字/_/-' }; if (RESERVED.indexOf(id) >= 0) return { ok: false, error: 'id 是内置技能保留名：' + id };
    var name = String(o.name || '').trim(); if (!name) return { ok: false, error: '缺少 name' };
    if (name.length > 40) return { ok: false, error: 'name 太长（≤40）' };
    var prompt = String(o.prompt || '').trim(); if (!prompt) return { ok: false, error: '缺少 prompt' };
    if (prompt.length > 8000) return { ok: false, error: 'prompt 太长（≤8000）' };
    var minAppVersion = String(o.minAppVersion || '').trim();
    if (minAppVersion && (!/^\d+\.\d+(\.\d+)?$/.test(minAppVersion) || minAppVersion.length > 20)) return { ok: false, error: 'minAppVersion 格式不对（如 29.5.0）' };
    var sockets = Array.isArray(o.sockets) ? o.sockets.map(String) : [];
    var bad = sockets.filter(function (x) { return READ_SOCKETS.indexOf(x) < 0; });
    if (bad.length) return { ok: false, error: '不支持的 socket：' + bad.join(', ') };
    var write = null;
    if (o.write != null) {
      if (!o.write || typeof o.write !== 'object' || Array.isArray(o.write) || o.write.target !== 'weekTasks') return { ok: false, error: 'write.target 只支持 weekTasks' };
      write = { target: 'weekTasks' };
    }
    if (write && sockets.indexOf('write.weekTasks') < 0) return { ok: false, error: '声明写入但 sockets 里没有 write.weekTasks' };
    if (!write && sockets.indexOf('write.weekTasks') >= 0) return { ok: false, error: 'sockets 有 write.weekTasks 但没有 write.target' };
    var rawInputs = Array.isArray(o.inputs) ? o.inputs : [];
    if (rawInputs.length > 6) return { ok: false, error: 'inputs 最多 6 个' };
    var inputs = [];
    for (var ii = 0; ii < rawInputs.length; ii++) {
      var x = rawInputs[ii];
      if (!x || typeof x !== 'object' || Array.isArray(x)) return { ok: false, error: 'inputs[' + ii + '] 不是对象' };
      var xid = String(x.id || ('in' + (ii + 1))).trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20) || ('in' + (ii + 1));
      var type = ['text', 'textarea', 'select'].indexOf(x.type) >= 0 ? x.type : 'text';
      var opts = [];
      if (type === 'select') opts = (x.options === 'subjects') ? 'subjects' : (Array.isArray(x.options) ? x.options.slice(0, 20).map(String) : []);
      inputs.push({ id: xid, label: String(x.label || xid).slice(0, 20), type: type, placeholder: String(x.placeholder || '').slice(0, 60), default: x.default == null ? '' : String(x.default).slice(0, 120), options: opts, required: !!x.required });
    }
    return { ok: true, skill: { schema: 'learn-skill/v1', id: id, name: name.slice(0, 40), icon: String(o.icon || '🧩').slice(0, 6), version: String(o.version || '1.0.0').slice(0, 20), author: String(o.author || '未署名').slice(0, 30), description: String(o.description || '').slice(0, 200), sockets: sockets.filter(function (x, i, a) { return a.indexOf(x) === i; }), write: write, inputs: inputs, systemPrompt: String(o.systemPrompt || '').slice(0, 4000), prompt: prompt, minAppVersion: minAppVersion } };
  }

  /* v30.0：版本比较 / 纯 JS SHA-256（校验下载的技能包） */
  function cmpVersion(a, b) {
    var x = String(a || '0').split('.'), y = String(b || '0').split('.');
    for (var i = 0; i < 3; i++) { var p = parseInt(x[i] || '0', 10) || 0, q = parseInt(y[i] || '0', 10) || 0; if (p !== q) return p > q ? 1 : -1; }
    return 0;
  }
  function appVersion() { try { return String((typeof window !== 'undefined' && window.__learnAppVersion) || '0.0.0'); } catch (e) { return '0.0.0'; } }
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function sha256Hex(input) {
    var bytes = new TextEncoder().encode(String(input == null ? '' : input));
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var l = bytes.length, padLen = (((l + 9 + 63) >> 6) << 6), buf = new Uint8Array(padLen);
    buf.set(bytes); buf[l] = 0x80;
    var bits = l * 8;
    var hi = Math.floor(bits / 0x100000000), lo = bits >>> 0;
    buf[padLen - 8] = (hi >>> 24) & 255; buf[padLen - 7] = (hi >>> 16) & 255; buf[padLen - 6] = (hi >>> 8) & 255; buf[padLen - 5] = hi & 255;
    buf[padLen - 4] = (lo >>> 24) & 255; buf[padLen - 3] = (lo >>> 16) & 255; buf[padLen - 2] = (lo >>> 8) & 255; buf[padLen - 1] = lo & 255;
    var w = new Uint32Array(64), i, off;
    for (off = 0; off < padLen; off += 64) {
      for (i = 0; i < 16; i++) w[i] = ((buf[off + i * 4] << 24) | (buf[off + i * 4 + 1] << 16) | (buf[off + i * 4 + 2] << 8) | buf[off + i * 4 + 3]) >>> 0;
      for (i = 16; i < 64; i++) { var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ ((~e) & g), t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
  }

  function wrapNative() {
    if (window.__cskillWrapped) return;
    window.__cskillWrapped = true;
    var orig = window.__nativeHttp;
    window.__nativeHttp = function (id, resJson) {
      if (id && id.indexOf(PREFIX) === 0) {
        var p = pending[id]; if (!p) return; delete pending[id];
        var r; try { r = JSON.parse(resJson); } catch (e) { p.reject(new Error('网络返回格式异常')); return; }
        if (r.ok) p.resolve({ status: r.status, body: r.body }); else p.reject(new Error(r.error || '网络请求失败'));
        return;
      }
      if (typeof orig === 'function') return orig(id, resJson);
    };
  }
  function postAI(url, headers, bodyStr) {
    return new Promise(function (resolve, reject) {
      var b = bridge();
      if (b && b.httpPostAsync) {
        wrapNative(); var id = PREFIX + (++seq), done = false;
        var timer = setTimeout(function () { if (pending[id]) { delete pending[id]; if (!done) { done = true; reject(new Error('AI 超时，请重试')); } } }, 240000);
        pending[id] = { resolve: function (v) { if (done) return; done = true; clearTimeout(timer); resolve(v); }, reject: function (e) { if (done) return; done = true; clearTimeout(timer); reject(e); } };
        try { b.httpPostAsync(url, JSON.stringify(headers), bodyStr, id); } catch (e) { clearTimeout(timer); delete pending[id]; if (!done) { done = true; reject(new Error('原生网络桥异常：' + ((e && e.message) || e))); } }
        return;
      }
      if (b && b.httpPost) {
        try { var r = JSON.parse(b.httpPost(url, JSON.stringify(headers), bodyStr)); if (r && r.ok) resolve({ status: r.status, body: r.body }); else reject(new Error((r && r.error) || '网络请求失败')); } catch (e) { reject(new Error('原生网络桥异常：' + ((e && e.message) || e))); } return;
      }
      fetch(url, { method: 'POST', headers: headers, body: bodyStr }).then(function (r) { return r.text().then(function (t) { if (r.ok) resolve({ status: r.status, body: t }); else reject(new Error('AI 请求失败（' + r.status + '）：' + String(t).slice(0, 160))); }); }, function (e) { reject(new Error('连不上 AI：' + ((e && e.message) || e))); });
    });
  }
  function callAI(sys, user) {
    var S = readS(), st = S.settings || {}, key = String(st.deepseekKey || '').trim();
    if (!key) return Promise.reject(new Error('还没有配置 DeepSeek Key'));
    var model = String(st.model || 'deepseek-flash'), base = String(st.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
    var body = { model: model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: 0.25, max_tokens: 1400, stream: false, thinking: { type: 'disabled' } };
    return postAI(base + '/chat/completions', { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key }, JSON.stringify(body)).then(function (r) {
      var j; try { j = JSON.parse(r.body); } catch (e) { throw new Error('AI 返回格式异常'); }
      var t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!t) throw new Error('AI 没有返回内容'); return String(t);
    });
  }

  function buildData(skill) {
    var S = readS(), out = {}, socks = skill.sockets || [];
    if (socks.indexOf('records') >= 0) {
      var recs = Array.isArray(S.records) ? S.records : [], un = recs.filter(function (r) { return r && !r.mastered; });
      var bySub = {}; un.forEach(function (r) { var k = String(r.subject || '未分类'); bySub[k] = (bySub[k] || 0) + 1; });
      out.wrongs = { total: recs.length, unmastered: un.length, bySubject: bySub, recent: un.slice().sort(function (a, b) { return (Number(b.lastReviewAt || b.createdAt || 0) - Number(a.lastReviewAt || a.createdAt || 0)); }).slice(0, 8).map(function (r) { return { subject: r.subject || '', question: String(r.question || '').replace(/\s+/g, ' ').slice(0, 80), errorTypes: Array.isArray(r.errorTypes) ? r.errorTypes.slice(0, 3) : [], mistake: String(r.mistakeSummary || '').replace(/\s+/g, ' ').slice(0, 80) }; }) };
    }
    if (socks.indexOf('exams') >= 0) {
      var ex = []; try { ex = JSON.parse(localStorage.getItem('xz_exam_archive_v1') || '[]') || []; } catch (e) { }
      var now = new Date(); now.setHours(0, 0, 0, 0);
      out.exams = (Array.isArray(ex) ? ex : []).map(function (x) { var p = String(x.date || '').split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); d.setHours(0, 0, 0, 0); return { name: x.name || '考试', date: x.date || '', subject: x.subject || '', days: isNaN(d.getTime()) ? null : Math.round((d - now) / 86400000) }; }).filter(function (x) { return x.date; }).slice(0, 10);
    }
    if (socks.indexOf('knowledge') >= 0) {
      var kp = []; try { kp = Object.keys(S.kpMemory || {}).slice(0, 30); } catch (e) { }
      out.knowledge = { count: Object.keys(S.kpMemory || {}).length, names: kp };
    }
    if (socks.indexOf('plans') >= 0) {
      var items = (S.weekTasks && Array.isArray(S.weekTasks.items)) ? S.weekTasks.items : [];
      out.plans = { weekTasks: items.slice(0, 10).map(function (x) { return { day: x.day || '', focus: x.focus || '', task: x.task || '', done: !!x.done }; }) };
    }
    return out;
  }
  function inputValues(skill) {
    var o = {}; (skill.inputs || []).forEach(function (x, i) { var el = $('cskillIn_' + i); o[x.label || x.id] = el ? el.value : ''; }); return o;
  }
  function renderMath(scope) {
    if (!scope) return;
    try { if (window.renderMathInElement) { window.renderMathInElement(scope, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }], throwOnError: false, strict: 'ignore' }); return; } } catch (e) { }
  }
  function fmtText(text) {
    var s = String(text == null ? '' : text).replace(/\r\n/g, '\n');
    var blocks = []; s = s.replace(/```[^\n]*\n?([\s\S]*?)```/g, function (m, b) { blocks.push(b || ''); return '@@CSCODE' + (blocks.length - 1) + '@@'; });
    s = esc(s); s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    s = s.replace(/@@CSCODE(\d+)@@/g, function (m, i) { return '<pre class="cs-pre"><code>' + esc(blocks[+i] || '') + '</code></pre>'; });
    return s;
  }
  function hideHub() { ['aiHub', 'aiHubBackdrop'].forEach(function (id) { var e = $(id); if (e) e.classList.remove('on'); }); }

  /* runner */
  function ensureRunner() {
    if ($('cskillRunner')) return;
    var w = document.createElement('div'); w.id = 'cskillRunner';
    w.innerHTML = '<div class="cs-bd" data-cskill-close="1"></div><div class="cs-sheet"><div class="cs-handle"></div><div class="cs-head"><div><b id="csTitle">自定义技能</b><span class="cs-tag" id="csTag">只读沙箱</span></div><button class="cs-x" type="button" data-cskill-close="1">✕</button></div><div class="cs-note" id="csDesc"></div><div id="csInputs"></div><div class="cs-actions"><button class="cs-btn" id="csRun" type="button">运行</button><button class="cs-btn ghost" id="csCopy" type="button" style="display:none">复制</button><button class="cs-btn" id="csSave" type="button" style="display:none">写入本周任务（需确认）</button><span class="cs-status" id="csStatus"></span></div><div id="csResult"></div></div>';
    document.body.appendChild(w);
    w.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('[data-cskill-close]')) closeRunner();
      if (ev.target.closest && ev.target.closest('#csRun')) runCustom();
      if (ev.target.closest && ev.target.closest('#csCopy')) copyCustom();
      if (ev.target.closest && ev.target.closest('#csSave')) saveCustomPlan();
    });
  }
  function openRunner(skill) {
    ensureRunner(); hideHub(); current = skill; lastText = ''; lastPlan = [];
    $('csTitle').textContent = (skill.icon || '🧩') + ' ' + skill.name;
    $('csDesc').textContent = (skill.description || '自定义技能') + (skill.write ? ' · 可写本周任务（需确认）' : ' · 只读') + '。数据会发给 AI。';
    var S = readS(), subs = Array.isArray(S.subjects) ? S.subjects : [], h = '';
    (skill.inputs || []).forEach(function (x, i) {
      h += '<label class="cs-lab">' + esc(x.label || x.id) + '<span>' + (x.required ? ' *' : '') + '</span>';
      if (x.type === 'select') {
        var opts = x.options === 'subjects' ? subs : (Array.isArray(x.options) ? x.options : []);
        h += '<select id="cskillIn_' + i + '" class="cs-input">' + opts.map(function (o) { return '<option value="' + esc(o) + '"' + (String(o) === x.default ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
      } else if (x.type === 'textarea') h += '<textarea id="cskillIn_' + i + '" class="cs-input" placeholder="' + esc(x.placeholder || '') + '">' + esc(x.default || '') + '</textarea>';
      else h += '<input id="cskillIn_' + i + '" class="cs-input" placeholder="' + esc(x.placeholder || '') + '" value="' + esc(x.default || '') + '">';
      h += '</label>';
    });
    $('csInputs').innerHTML = h || '<div class="cs-hint">这个技能不需要填写参数。</div>';
    $('csResult').innerHTML = ''; $('csRun').disabled = false;
    $('csStatus').textContent = '只读运行；结果不写回数据。';
    $('csCopy').style.display = 'none';
    $('csSave').style.display = 'none';
    $('csTag').textContent = skill.write ? '可写本周任务' : '只读沙箱';
    $('cskillRunner').classList.add('on');
  }
  function closeRunner() { var o = $('cskillRunner'); if (o) o.classList.remove('on'); current = null; }
  function runCustom() {
    if (!current) return;
    var missing = (current.inputs || []).filter(function (x, i) { var el = $('cskillIn_' + i); return x.required && (!el || !String(el.value || '').trim()); });
    if (missing.length) { $('csStatus').textContent = '请填写：' + missing.map(function (x) { return x.label || x.id; }).join('、'); return; }
    $('csRun').disabled = true; $('csStatus').textContent = 'AI 正在运行…'; $('csResult').innerHTML = ''; $('csCopy').style.display = 'none';
    var data = buildData(current), inputs = inputValues(current);
    var sys = current.systemPrompt || '你是一个学习助手。只根据学生给出的数据回答；不知道就说不确定；不要编造。用中文，简洁可执行。';
    var prompt = String(current.prompt || '');
    var dstr = JSON.stringify(data), istr = JSON.stringify(inputs);
    var hasD = prompt.indexOf('{{data}}') >= 0, hasI = prompt.indexOf('{{inputs}}') >= 0;
    prompt = prompt.replace(/\{\{data\}\}/g, dstr).replace(/\{\{inputs\}\}/g, istr);
    if (!hasD && (current.sockets || []).length) prompt += '\n\n【本机数据】\n' + dstr;
    if (!hasI) prompt += '\n\n【用户输入】\n' + istr;
    if (current.write && current.write.target === 'weekTasks') prompt += '\n\n【输出格式】只输出 JSON：{"items":[{"day":"今天/明天/周X","focus":"科目或知识点","task":"具体任务"}]}；不要 markdown，不要解释。';
    callAI(sys, prompt).then(function (text) {
      lastText = text;
      if (current.write && current.write.target === 'weekTasks') {
        var plan = parsePlanJson(text);
        if (!plan) {
          lastPlan = []; $('csResult').innerHTML = '<div class="cs-doc"><div class="cs-answer">' + fmtText(text) + '</div></div>';
          renderMath($('csResult')); $('csStatus').textContent = 'AI 返回不是可写入的 JSON；未写入。'; $('csSave').style.display = 'none';
        } else {
          lastPlan = plan; $('csResult').innerHTML = renderPlanPreview(plan);
          $('csStatus').textContent = '已生成，核对后再决定是否写入本周任务'; $('csSave').style.display = 'inline-block';
        }
      } else {
        $('csResult').innerHTML = '<div class="cs-doc"><div class="cs-answer">' + fmtText(text) + '</div></div>';
        renderMath($('csResult')); $('csStatus').textContent = '完成（只读，未写入任何数据）'; $('csCopy').style.display = 'inline-block';
      }
      $('csRun').disabled = false;
    }, function (e) {
      $('csStatus').textContent = '失败：' + ((e && e.message) || e); $('csRun').disabled = false;
    });
  }
  function parsePlanJson(text) {
    var t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    var i = t.indexOf('{'), j = t.lastIndexOf('}'); if (i < 0 || j <= i) return null;
    var o; try { o = JSON.parse(t.slice(i, j + 1)); } catch (e) { return null; }
    var arr = o && Array.isArray(o.items) ? o.items : (Array.isArray(o) ? o : []);
    arr = arr.filter(function (x) { return x && (x.day || x.focus || x.task); }).slice(0, 15).map(function (x) { return { day: String(x.day || '').slice(0, 20), focus: String(x.focus || '').slice(0, 30), task: String(x.task || '').slice(0, 80), done: false }; });
    return arr.length ? arr : null;
  }
  function renderPlanPreview(items) {
    var h = '<div class="cs-doc"><div class="cs-answer">';
    items.forEach(function (x) { h += '<div class="cs-plan-item"><b>' + esc(x.day || '') + '</b> ' + esc(x.focus || '') + (x.task ? '：' + esc(x.task) : '') + '</div>'; });
    h += '</div></div>'; return h;
  }
  function weekStartKey() {
    var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function saveCustomPlan() {
    if (!current || !lastPlan || !lastPlan.length) { $('csStatus').textContent = '还没有可写入的计划'; return; }
    if (!window.confirm('把这份计划写入「本周任务」吗？\n\n这是自定义技能生成的；会替换原来的本周任务，错题/知识点不动。')) return;
    var S = readS();
    S.weekTasks = { weekStart: weekStartKey(), source: 'custom:' + current.id, createdAt: Date.now(), items: lastPlan.map(function (x) { return { day: x.day, focus: x.focus, task: x.task, done: false }; }) };
    try { localStorage.setItem('xz_wrongbook_v1', JSON.stringify(S)); } catch (e) { $('csStatus').textContent = '写入失败：' + ((e && e.message) || e); return; }
    $('csStatus').textContent = '已写入本周任务'; try { if (window.__learnReload) window.__learnReload(); } catch (e) { } closeRunner();
  }
  function copyCustom() {
    if (!lastText) return;
    try { var ta = document.createElement('textarea'); ta.value = lastText; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); document.body.removeChild(ta); $('csStatus').textContent = ok ? '已复制' : '复制失败，请长按选择'; } catch (e) { $('csStatus').textContent = '复制失败，请长按选择'; }
  }

  /* manager：技能库 / 我的技能 / 内置 */
  var mgrTab = 'library';
  function ensureManager() {
    if ($('cskillManager')) return;
    var w = document.createElement('div'); w.id = 'cskillManager';
    w.innerHTML = '<div class="cs-bd" data-cskill-close="1"></div><div class="cs-sheet"><div class="cs-handle"></div><div class="cs-head"><div><b>🧩 技能库</b><span class="cs-tag">选一个装上</span></div><button class="cs-x" type="button" data-cskill-close="1">✕</button></div><div class="cs-note">选技能装上；装好后在 AI 助手打开。不执行代码。</div><div id="csList"></div><div class="cs-status" id="csMgrStatus" style="margin-top:6px"></div></div>';
    document.body.appendChild(w);
    w.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('[data-cskill-close]')) closeManager();
      var tab = ev.target.closest ? ev.target.closest('[data-cs-tab]') : null;
      if (tab) { mgrTab = tab.getAttribute('data-cs-tab') || 'library'; renderManager(); return; }
      if (ev.target.closest && ev.target.closest('#csInstallBtn')) { installFromField(); return; }
      if (ev.target.closest && ev.target.closest('#csPaste')) { if (window.__learnPasteInto) window.__learnPasteInto('csInstallText'); return; }
      if (ev.target.closest && ev.target.closest('#csCatLoad')) { loadCatalog(); return; }
      var ci = ev.target.closest ? ev.target.closest('[data-cs-cat-install]') : null;
      if (ci) { installRemote(ci.getAttribute('data-cs-cat-install') || ''); return; }
      if (ev.target.closest && ev.target.closest('#csPickFile')) { pickSkillFile(); return; }
      var fe = ev.target.closest ? ev.target.closest('[data-cs-file]') : null;
      if (fe) { exportSkillFile(fe.getAttribute('data-cs-file') || ''); return; }
      var ce = ev.target.closest ? ev.target.closest('[data-cs-code]') : null;
      if (ce) { copySkillCode(ce.getAttribute('data-cs-code') || ''); return; }
      if (ev.target.closest && ev.target.closest('#csTemplate')) templateSkill();
      if (ev.target.closest && ev.target.closest('#csTemplate2')) templateWriteSkill();
      var ins = ev.target.closest ? ev.target.closest('[data-cs-install]') : null;
      if (ins) { installLibrary(ins.getAttribute('data-cs-install') || ''); return; }
      var tg = ev.target.closest ? ev.target.closest('[data-cs-toggle]') : null;
      if (tg) { var tid = tg.getAttribute('data-cs-toggle'); if (tid) { setEnabled(tid, !isEnabled(tid)); renderManager(); refreshHubButtons(); if ($('csMgrStatus')) $('csMgrStatus').textContent = isEnabled(tid) ? '已启用' : '已停用'; } return; }
      var del = ev.target.closest ? ev.target.closest('[data-cs-del]') : null;
      if (del) { if (window.confirm('删除这个技能？不影响其他数据。')) { saveSkills(readSkills().filter(function (x) { return x.id !== del.getAttribute('data-cs-del'); })); renderManager(); refreshHubButtons(); if ($('csMgrStatus')) $('csMgrStatus').textContent = '已删除'; } return; }
    });
  }
  function openManager() { ensureManager(); hideHub(); mgrTab = 'library'; renderManager(); $('cskillManager').classList.add('on'); var u = readCatUrl(); if (u && !remoteLoaded && !remoteLoading) loadCatalog(true); }
  function closeManager() { var o = $('cskillManager'); if (o) o.classList.remove('on'); }
  function installLibrary(id) {
    var lib = LIBRARY.filter(function (x) { return x.id === id; })[0];
    if (!lib) { if ($('csMgrStatus')) $('csMgrStatus').textContent = '技能库里没有这个技能'; return; }
    var list = readSkills();
    if (list.some(function (x) { return x.id === lib.id; })) { if ($('csMgrStatus')) $('csMgrStatus').textContent = '已经装过了，可在「我的技能」里启用/停用'; return; }
    if (list.length >= 6) { if ($('csMgrStatus')) $('csMgrStatus').textContent = '最多 6 个技能，先去「我的技能」删一个'; return; }
    var v = validateSkill(Object.assign({}, lib, { author: '官方' }));
    if (!v.ok) { if ($('csMgrStatus')) $('csMgrStatus').textContent = '技能配置有误：' + v.error; return; }
    list.push(v.skill); saveSkills(list); renderManager(); refreshHubButtons();
    if ($('csMgrStatus')) $('csMgrStatus').textContent = '已安装「' + lib.name + '」；到 AI 助手就能用';
  }
  function renderManager() {
    var tabs = '<div class="cs-tabs">' + [['library', '技能库'], ['mine', '我的技能'], ['builtin', '内置']].map(function (x) {
      return '<button type="button" class="cs-tab' + (mgrTab === x[0] ? ' on' : '') + '" data-cs-tab="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
    var body = '', list = readSkills(), h = '';
    if (mgrTab === 'library') {
      body += '<div class="cs-hint" style="margin-bottom:4px">点「安装」就装好；装好后在 AI 助手里打开。</div>';
      LIBRARY.forEach(function (lib) {
        var inst = list.some(function (x) { return x.id === lib.id; });
        body += '<div class="cs-lib"><div class="cs-lib-main"><b>' + esc(lib.icon) + ' ' + esc(lib.name) + '</b><p>' + esc(lib.description) + '</p><span>官方 · ' + (lib.write ? '可写本周任务' : '只读') + '</span></div><button type="button" class="cs-btn sm' + (inst ? ' ghost' : '') + '" data-cs-install="' + esc(lib.id) + '"' + (inst ? ' disabled' : '') + '>' + (inst ? '已安装' : '安装') + '</button></div>';
      });
      body += '<details class="cs-cat"' + ((catUrl || readCatUrl()) ? ' open' : '') + '><summary>在线目录（电脑端平台）</summary>';
      body += '<div class="cs-hint">粘贴目录地址，加载后就能一键安装；目录站需要允许跨域。</div>';
      body += '<label class="cs-lab">目录地址（catalog.json）<input id="csCatUrl" class="cs-input" placeholder="https://你的域名/catalog.json" value="' + esc(catUrl || readCatUrl()) + '"></label>';
      body += '<div class="cs-actions"><button class="cs-btn sm" id="csCatLoad" type="button">' + (remoteLoading ? '加载中…' : '加载目录') + '</button><span class="cs-status" id="csCatStatus">' + esc(remoteError || (remoteLoaded ? ('已加载 ' + remoteSkills.length + ' 个技能') : '')) + '</span></div>';
      if (remoteSkills.length) {
        var ilist = readSkills();
        remoteSkills.forEach(function (x) {
          var inst = ilist.filter(function (y) { return y.id === x.id; })[0];
          var label = !inst ? '安装' : (String(inst.version || '') !== String(x.version || '') ? '更新' : '已安装');
          var dis = (inst && label === '已安装') ? ' disabled' : '';
          body += '<div class="cs-lib"><div class="cs-lib-main"><b>' + esc(x.icon || '🧩') + ' ' + esc(x.name) + '</b><p>' + esc(x.description || '') + '</p><span>' + esc(x.author || '未署名') + ' · v' + esc(x.version || '1.0.0') + ' · ' + (x.readonly === false ? '可写' : '只读') + '</span></div><button type="button" class="cs-btn sm' + (dis ? ' ghost' : '') + '" data-cs-cat-install="' + esc(x.id) + '"' + dis + '>' + label + '</button></div>';
        });
      }
      body += '</details>';
    } else if (mgrTab === 'mine') {
      body += '<label class="cs-lab">粘贴安装链接 / 技能码 / JSON<textarea id="csInstallText" class="cs-input" placeholder="别人发来的链接、LSK1: 技能码、或 JSON 都行" style="min-height:60px"></textarea></label>';
      body += '<div class="cs-actions"><button class="cs-btn sm" id="csInstallBtn" type="button">安装</button><button class="cs-btn ghost sm" id="csPaste" type="button">📋 粘贴</button><button class="cs-btn ghost sm" id="csPickFile" type="button">从文件…</button><span class="cs-hint" style="margin:0">链接要能直接下载技能包</span></div>';
      body += '<div class="cs-hint">' + (list.length ? '已安装 ' + list.length + '/6 个；点「复制码」发给别人，对方粘贴即可。' : '还没有技能；先去「技能库」选一个，或粘贴别人的技能码。') + '</div>';
      list.forEach(function (s) {
        var on = isEnabled(s.id);
        body += '<div class="cs-row"><div class="cs-row-main"><b>' + esc(s.icon || '🧩') + ' ' + esc(s.name) + '</b><span>v' + esc(s.version || '1.0.0') + ' · ' + esc(s.author || '未署名') + ' · ' + (s.write ? '可写本周任务' : '只读') + ' · ' + (on ? '启用中' : '已停用') + '</span></div><button type="button" class="cs-mini' + (on ? '' : ' off') + '" data-cs-toggle="' + esc(s.id) + '">' + (on ? '停用' : '启用') + '</button><button type="button" class="cs-mini" data-cs-code="' + esc(s.id) + '">复制码</button><button type="button" class="cs-mini" data-cs-file="' + esc(s.id) + '">文件</button><button type="button" class="cs-mini del" data-cs-del="' + esc(s.id) + '">删除</button></div>';
      });
      body += '<details class="cs-import"><summary>高级：自己写 JSON / 示例</summary><div class="cs-actions" style="margin-top:6px"><button class="cs-btn ghost sm" id="csTemplate" type="button">填入只读示例</button><button class="cs-btn ghost sm" id="csTemplate2" type="button">填入写入示例</button></div><div class="cs-hint" style="margin-top:4px">示例会填到上面的安装框；改好后点「安装」。</div></details>';
    } else {
      body += '<div class="cs-hint" style="margin-bottom:4px">App 自带的 2 个技能，可停用/启用。</div>';
      BUILTIN.forEach(function (s) {
        var on = isEnabled(s.id);
        body += '<div class="cs-row"><div class="cs-row-main"><b>' + esc(s.icon) + ' ' + esc(s.name) + '</b><span>v' + esc(s.version) + ' · 内置 · ' + (s.write ? '可写本周任务' : '只读') + ' · ' + (on ? '启用中' : '已停用') + '</span></div><button type="button" class="cs-mini' + (on ? '' : ' off') + '" data-cs-toggle="' + esc(s.id) + '">' + (on ? '停用' : '启用') + '</button></div>';
      });
    }
    if ($('csList')) $('csList').innerHTML = tabs + body;
  }
  function templateSkill() {
    if ($('csInstallText')) $('csInstallText').value = JSON.stringify({ schema: 'learn-skill/v1', id: 'my-skill', name: '我的错题问法', icon: '🧩', version: '1.0.0', author: '我', description: '根据我的错题给一个复习建议', sockets: ['records', 'exams'], inputs: [{ id: 'focus', label: '想重点看什么', type: 'text', placeholder: '如 极限 / 线代', default: '' }], systemPrompt: '你是学习教练，只根据给出的数据回答，不要编造。', prompt: '【我的错题数据】{{data}}\n【我的输入】{{inputs}}\n请给 3 条今天能执行的小建议，每条一句话。' }, null, 2);
    if ($('csMgrStatus')) $('csMgrStatus').textContent = '示例已填入，改好后点导入';
  }
  function templateWriteSkill() {
    if ($('csInstallText')) $('csInstallText').value = JSON.stringify({ schema: 'learn-skill/v1', id: 'my-week-plan', name: '我的周计划', icon: '🗂️', version: '1.0.0', author: '我', description: '根据错题写一份本周任务（写入前确认）', sockets: ['records', 'exams', 'write.weekTasks'], write: { target: 'weekTasks' }, inputs: [{ id: 'days', label: '给自己几天', type: 'text', default: '5', placeholder: '如 5' }], systemPrompt: '你是学习教练，只根据给出的数据排计划，不要编造。', prompt: '【错题数据】{{data}}\n【输入】{{inputs}}\n请排一份可执行的本周任务，每天 2 条以内。' }, null, 2);
    if ($('csMgrStatus')) $('csMgrStatus').textContent = '写入示例已填入；导入后会多一个可写技能';
  }
  function importSkill() {
    installFromField(); return;
    var raw = ($('csJson') && $('csJson').value || '').trim(); if (!raw) { $('csMgrStatus').textContent = '先粘贴 JSON'; return; }
    var o; try { o = JSON.parse(raw); } catch (e) { $('csMgrStatus').textContent = 'JSON 解析失败：' + ((e && e.message) || e); return; }
    var arr = Array.isArray(o) ? o : [o], list = readSkills(), added = 0, errs = [];
    arr.forEach(function (item) { var v = validateSkill(item); if (!v.ok) { errs.push(v.error); return; } var idx = list.findIndex(function (x) { return x.id === v.skill.id; }); if (idx >= 0) list[idx] = v.skill; else list.push(v.skill); added++; });
    if (!added) { $('csMgrStatus').textContent = '导入失败：' + (errs[0] || '无有效技能'); return; }
    if (list.length > 6) list = list.slice(0, 6);
    saveSkills(list); renderManager(); refreshHubButtons(); $('csMgrStatus').textContent = '已导入 ' + added + ' 个；可在 AI 助手里打开';
  }

  function wrapNativeJson() {
    if (window.__cskillJsonWrapped) return;
    window.__cskillJsonWrapped = true;
    var orig = window.__nativeJson;
    window.__nativeJson = function (id, content, err) {
      if (id && id.indexOf('cskillpkg_') === 0) {
        var cb = pkgCb; pkgCb = null;
        if (cb) cb(content, err);
        return;
      }
      if (typeof orig === 'function') return orig(id, content, err);
    };
  }
  function applySkillText(text) {
    var o; try { o = JSON.parse(String(text || '')); } catch (e) { $('csMgrStatus').textContent = '技能文件解析失败：' + ((e && e.message) || e); return; }
    var raw = (o && o.format === PKG_FORMAT && o.skill) ? o.skill : o;
    var arr = Array.isArray(raw) ? raw : [raw], list = readSkills(), added = 0, updated = 0, errs = [];
    arr.forEach(function (item) {
      var v = validateSkill(item);
      if (!v.ok) { errs.push(v.error); return; }
      if (v.skill.minAppVersion && cmpVersion(appVersion(), v.skill.minAppVersion) < 0) { errs.push('「' + v.skill.name + '」需要 App v' + v.skill.minAppVersion + ' 或更高'); return; }
      var idx = list.findIndex(function (x) { return x.id === v.skill.id; });
      if (idx >= 0) { list[idx] = v.skill; updated++; } else { list.push(v.skill); added++; }
    });
    if (!added && !updated) { $('csMgrStatus').textContent = '安装失败：' + (errs[0] || '文件里没有有效技能'); return; }
    if (list.length > 6) list = list.slice(0, 6);
    saveSkills(list); renderManager(); refreshHubButtons();
    var fi = $('csInstallText'); if (fi) fi.value = '';
    $('csMgrStatus').textContent = (added ? '已安装 ' + added + ' 个' : '') + (updated ? (added ? '，' : '') + '已更新 ' + updated + ' 个' : '') + '；到 AI 助手打开';
  }
  function pickSkillFile() {
    wrapNativeJson();
    var b = bridge();
    if (b && b.pickJson) {
      pkgCb = function (content, err) {
        if (err === 'cancel') return;
        if (err) { $('csMgrStatus').textContent = '读取技能文件失败：' + err; return; }
        applySkillText(content);
      };
      try { b.pickJson('cskillpkg_' + (++pkgSeq)); }
      catch (e) { pkgCb = null; $('csMgrStatus').textContent = '打不开文件选择器：' + ((e && e.message) || e); }
      return;
    }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,.learnskill,application/json';
    inp.onchange = function () { var f = inp.files && inp.files[0]; if (!f) return; var fr = new FileReader(); fr.onload = function () { applySkillText(String(fr.result)); }; fr.onerror = function () { $('csMgrStatus').textContent = '读取文件失败'; }; fr.readAsText(f); };
    inp.click();
  }
  function exportSkillFile(id) {
    var sk = readSkills().filter(function (x) { return x.id === id; })[0];
    if (!sk) { $('csMgrStatus').textContent = '没找到这个技能'; return; }
    var pkg = { format: PKG_FORMAT, exportedAt: Date.now(), skill: sk };
    var name = String(sk.name || 'skill').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30) + '.learnskill.json';
    var text = JSON.stringify(pkg, null, 2);
    try {
      var b = bridge();
      if (b && b.saveFile) { b.saveFile(name, text, 'application/json'); $('csMgrStatus').textContent = '已保存到 下载/AI错题本/' + name + '；发给别人即可安装'; return; }
    } catch (e) { }
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      $('csMgrStatus').textContent = '已导出 ' + name;
    } catch (e) { $('csMgrStatus').textContent = '导出失败：' + ((e && e.message) || e); }
  }
  function b64uEncode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uDecode(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function copyText(text) {
    var b = bridge();
    if (b && b.copyText) { try { b.copyText(text); return true; } catch (e) { } }
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return true; } } catch (e) { }
    try {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select(); var ok = document.execCommand('copy'); document.body.removeChild(ta); return ok;
    } catch (e) { return false; }
  }
  function copySkillCode(id) {
    var sk = readSkills().filter(function (x) { return x.id === id; })[0];
    if (!sk) { $('csMgrStatus').textContent = '没找到这个技能'; return; }
    var pkg = { format: PKG_FORMAT, exportedAt: Date.now(), skill: sk };
    var code = 'LSK1:' + b64uEncode(JSON.stringify(pkg));
    var ok = copyText(code);
    if (ok) $('csMgrStatus').textContent = '已复制安装码；发给别人，对方在「我的技能」粘贴即可';
    else {
      var el = $('csInstallText'); if (el) { el.value = code; el.focus(); el.select(); }
      $('csMgrStatus').textContent = '复制失败：已填入安装框，请长按全选复制';
    }
  }
  function installFromField() {
    var el = $('csInstallText'), raw = (el && el.value || '').trim();
    if (!raw) { $('csMgrStatus').textContent = '先粘贴链接、技能码或 JSON'; return; }
    if (/^https?:\/\//i.test(raw)) {
      $('csMgrStatus').textContent = '正在读取链接…';
      fetch(raw, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (t) { applySkillText(t); })
        .catch(function (e) { $('csMgrStatus').textContent = '链接读取失败：' + ((e && e.message) || e) + '；可让对方用「复制码」发你'; });
      return;
    }
    if (/^LSK1:/i.test(raw)) {
      try { raw = b64uDecode(raw.slice(5)); } catch (e) { $('csMgrStatus').textContent = '技能码解码失败，可能复制不完整'; return; }
    }
    applySkillText(raw);
  }
  function readCatUrl() { try { return localStorage.getItem(CAT_KEY) || ''; } catch (e) { return ''; } }
  function normCatUrl(u) {
    u = String(u || '').trim();
    if (!/^https?:\/\//i.test(u)) return '';
    if (!/\.json(\?|#|$)/i.test(u)) u = u.replace(/\/+$/, '') + '/catalog.json';
    return u;
  }
  function loadCatalog(silent) {
    var inp = $('csCatUrl'), raw = (inp && inp.value.trim()) || catUrl || readCatUrl();
    var url = normCatUrl(raw);
    if (!url) { remoteError = '请填 catalog.json 地址（http/https）'; renderManager(); return; }
    catUrl = url; try { localStorage.setItem(CAT_KEY, url); } catch (e) { }
    remoteLoading = true; remoteError = ''; renderManager();
    fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (t) {
      var o; try { o = JSON.parse(t); } catch (e) { throw new Error('返回不是 JSON'); }
      if (!o || o.schema !== 'learn-skill-catalog/v1' || !Array.isArray(o.skills)) throw new Error('不是 learn-skill-catalog/v1 目录');
      remoteSkills = o.skills.filter(function (x) { return x && x.id && x.name; });
      remoteLoaded = true; remoteLoading = false; remoteError = ''; renderManager();
    }).catch(function (e) {
      remoteLoading = false; remoteError = '加载失败：' + ((e && e.message) || e) + '（目录站需允许跨域）'; renderManager();
    });
  }
  function installRemote(id) {
    var item = remoteSkills.filter(function (x) { return x.id === id; })[0];
    if (!item) return;
    if (!item.package) { $('csMgrStatus').textContent = '目录里没有 package 地址'; return; }
    var pkgUrl; try { pkgUrl = new URL(item.package, catUrl).href; } catch (e) { pkgUrl = item.package; }
    $('csMgrStatus').textContent = '正在下载「' + item.name + '」…';
    fetch(pkgUrl, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (t) {
      var expected = String(item.sha256 || '').trim().toLowerCase();
      if (expected) {
        var got = sha256Hex(t);
        if (got !== expected) throw new Error('技能包校验失败（sha256 不一致），可能被改动，已拒绝安装');
      }
      applySkillText(t);
    }).catch(function (e) { $('csMgrStatus').textContent = '下载失败：' + ((e && e.message) || e); });
  }
  function refreshHubButtons() {
    var hub = $('aiHub'); if (!hub) return;
    hub.querySelectorAll('[data-cskill-run]').forEach(function (b) { b.remove(); });
    var mgr = $('aiHubSkillMgr'); if (mgr) mgr.remove();
    injectButtons();
    applyBuiltinPrefs();
  }
  function injectButtons() {
    var hub = $('aiHub'); if (!hub) return;
    if (!$('aiHubSkillMgr')) {
      var mgr = document.createElement('button'); mgr.type = 'button'; mgr.className = 'ai-hub-opt skillmgr'; mgr.id = 'aiHubSkillMgr';
      mgr.innerHTML = '<b>🧩 技能库</b><span>选技能装上 · 我的技能 · 内置</span>';
      hub.appendChild(mgr);
    }
    readSkills().forEach(function (s) {
      if (!isEnabled(s.id)) return;
      if (hub.querySelector('[data-cskill-run="' + s.id + '"]')) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ai-hub-opt custom'; b.setAttribute('data-cskill-run', s.id);
      b.innerHTML = '<b>' + esc(s.icon || '🧩') + ' ' + esc(s.name) + '</b><span>自定义技能 · ' + (s.write ? '可写本周任务（需确认）' : '只读') + '</span>';
      hub.appendChild(b);
    });
  }
  document.addEventListener('click', function (ev) {
    var m = ev.target.closest ? ev.target.closest('#aiHubSkillMgr') : null;
    if (m) { ev.preventDefault(); ev.stopPropagation(); openManager(); return; }
    var b = ev.target.closest ? ev.target.closest('[data-cskill-run]') : null;
    if (b) {
      var sk = readSkills().filter(function (x) { return x.id === b.getAttribute('data-cskill-run'); })[0];
      if (sk) { ev.preventDefault(); ev.stopPropagation(); openRunner(sk); }
    }
  });
  if (typeof window !== 'undefined') {
    window.__skillValidateForTest = validateSkill;
    window.__skillSha256ForTest = sha256Hex;
  }
  injectButtons();
  applyBuiltinPrefs();
})();
