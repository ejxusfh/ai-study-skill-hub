/* AI 学习手账 · 静态技能目录
 * 只读取同目录下的 catalog.json，纯静态；不登录、不收集数据、不加载第三方脚本。
 * 技能包只用于下载和详情展示，页面不执行技能里的任何内容。
 */
(function () {
  'use strict';

  var CATALOG_URL = 'catalog.json';
  var SOCKET_LABELS = {
    records: '错题记录',
    exams: '考试档案',
    knowledge: '知识点',
    plans: '计划与本周任务',
    'write.weekTasks': '写本周任务'
  };
  var INPUT_TYPE_LABELS = {
    text: '单行文本',
    textarea: '多行文本',
    select: '下拉选择'
  };

  var state = {
    status: 'loading',
    skills: [],
    byId: new Map(),
    allTags: [],
    query: '',
    activeTag: '',
    detailSeq: 0,
    detailSkill: null,
    packageCache: new Map(),
    toastTimer: null,
    loadSeq: 0
  };

  var els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function normalizeText(value) {
    return String(value == null ? '' : value).normalize('NFKC').toLowerCase();
  }

  function normalizeSockets(skill) {
    var list = Array.isArray(skill.sockets) ? skill.sockets : [];
    return list.map(function (x) { return String(x); });
  }

  function readPermissions(skill) {
    var sockets = normalizeSockets(skill);
    var canWrite = sockets.indexOf('write.weekTasks') >= 0 ||
      (skill.write && typeof skill.write === 'object' && skill.write.target === 'weekTasks');
    return {
      sockets: sockets,
      canWrite: !!canWrite,
      readSockets: sockets.filter(function (x) { return x !== 'write.weekTasks'; })
    };
  }

  function socketLabel(name) {
    return SOCKET_LABELS[name] || name;
  }

  function packageUrl(skill) {
    var path = String(skill.package == null ? '' : skill.package).trim();
    if (!path) return '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.indexOf('//') === 0 || path.indexOf('..') >= 0) return '';
    return path;
  }

  function downloadName(skill) {
    var base = String(skill.name || skill.id || 'skill').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
    return (base || 'skill') + '.learnskill.json';
  }

  function makeDownloadLink(skill, className) {
    var anchor = el('a', className, '下载技能包');
    var href = packageUrl(skill);
    if (href) {
      anchor.href = href;
      anchor.download = downloadName(skill);
    } else {
      anchor.removeAttribute('href');
      anchor.setAttribute('aria-disabled', 'true');
      anchor.classList.add('is-disabled');
    }
    return anchor;
  }

  /* ---------- loading / errors ---------- */

  function makeSkeleton() {
    var card = el('div', 'skeleton-card');
    card.setAttribute('aria-hidden', 'true');
    ['sk sk-icon', 'sk sk-title', 'sk sk-line', 'sk sk-line short', 'sk sk-pill', 'sk sk-btn'].forEach(function (cls) {
      card.appendChild(el('span', cls));
    });
    return card;
  }

  function showLoading() {
    state.status = 'loading';
    els.grid.innerHTML = '';
    for (var i = 0; i < 4; i++) els.grid.appendChild(makeSkeleton());
    els.grid.setAttribute('aria-busy', 'true');
    els.empty.hidden = true;
    els.error.hidden = true;
    els.summary.textContent = '正在读取技能目录…';
    els.clearFilters.hidden = true;
    els.tagFilters.innerHTML = '';
    els.updated.textContent = '—';
    els.count.textContent = '—';
  }

  function showError(error) {
    state.status = 'error';
    els.grid.innerHTML = '';
    els.grid.setAttribute('aria-busy', 'false');
    els.empty.hidden = true;
    els.error.hidden = false;
    els.summary.textContent = '技能目录读取失败。';
    els.clearFilters.hidden = true;

    var detail;
    if (error && error.name === 'SyntaxError') {
      detail = 'catalog.json 不是合法的 JSON，请检查文件格式。';
    } else if (location.protocol === 'file:') {
      detail = '浏览器不允许页面直接读取本地 catalog.json。';
    } else {
      detail = '无法读取 catalog.json' + (error && error.message ? '（' + error.message + '）' : '') + '。';
    }
    els.errorDetail.textContent = detail;
    els.errorHint.textContent = location.protocol === 'file:'
      ? '你正在直接双击打开 index.html。请按 README 用本地静态服务器或部署后的 HTTPS 地址打开。'
      : '请检查网络后重试；若刚部署，确认 catalog.json 与 index.html 在同一目录且文件名大小写一致。';
  }

  async function loadCatalog() {
    var seq = ++state.loadSeq;
    showLoading();
    try {
      var res = await fetch(CATALOG_URL + '?v=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      if (!data || data.schema !== 'learn-skill-catalog/v1' || !Array.isArray(data.skills)) {
        throw new Error('目录格式不正确（需要 learn-skill-catalog/v1）');
      }
      if (seq !== state.loadSeq) return;

      var skills = data.skills.filter(function (item) {
        return item && typeof item === 'object' && !Array.isArray(item) &&
          typeof item.id === 'string' && typeof item.name === 'string';
      }).map(function (item) {
        return Object.assign({}, item, {
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          sockets: normalizeSockets(item)
        });
      });

      state.status = 'ready';
      state.skills = skills;
      state.byId = new Map();
      skills.forEach(function (skill) { state.byId.set(skill.id, skill); });

      var tags = [];
      skills.forEach(function (skill) {
        skill.tags.forEach(function (tag) {
          var clean = tag.trim();
          if (clean && tags.indexOf(clean) < 0) tags.push(clean);
        });
      });
      state.allTags = tags;
      if (state.activeTag && tags.indexOf(state.activeTag) < 0) state.activeTag = '';

      els.grid.setAttribute('aria-busy', 'false');
      els.updated.textContent = data.updatedAt ? String(data.updatedAt) : '未标注';
      els.count.textContent = String(skills.length);
      buildTagFilters();
      applyFilters();
    } catch (error) {
      if (seq !== state.loadSeq) return;
      showError(error);
    }
  }

  /* ---------- filters ---------- */

  function buildTagFilters() {
    els.tagFilters.innerHTML = '';
    var options = [{ label: '全部', value: '' }].concat(state.allTags.map(function (tag) {
      return { label: tag, value: tag };
    }));
    options.forEach(function (option) {
      var button = el('button', 'tag-chip', option.label);
      button.type = 'button';
      button.dataset.tag = option.value;
      button.setAttribute('aria-pressed', option.value === state.activeTag ? 'true' : 'false');
      els.tagFilters.appendChild(button);
    });
  }

  function updateTagButtons() {
    Array.prototype.forEach.call(els.tagFilters.querySelectorAll('.tag-chip'), function (button) {
      button.setAttribute('aria-pressed', button.dataset.tag === state.activeTag ? 'true' : 'false');
    });
  }

  function applyFilters() {
    if (state.status !== 'ready') return;

    var query = normalizeText(state.query.trim());
    var activeTag = state.activeTag;
    var visible = state.skills.filter(function (skill) {
      if (activeTag && skill.tags.indexOf(activeTag) < 0) return false;
      if (!query) return true;
      var haystack = normalizeText([
        skill.id, skill.name, skill.author, skill.description
      ].concat(skill.tags).join(' '));
      return haystack.indexOf(query) >= 0;
    });

    renderSkills(visible);
    updateTagButtons();

    var filtered = !!(state.query.trim() || activeTag);
    els.clearFilters.hidden = !filtered;

    var total = state.skills.length;
    if (total === 0) {
      els.summary.textContent = '目录里还没有技能。';
    } else if (filtered) {
      els.summary.textContent = '筛选结果：' + visible.length + ' / ' + total + ' 个技能';
    } else {
      var writable = state.skills.filter(function (skill) { return skill.readonly === false; }).length;
      els.summary.textContent = '共 ' + total + ' 个技能 · 只读 ' + (total - writable) + ' 个' + (writable ? ' · 可写 ' + writable + ' 个' : '');
    }

    var emptyCatalog = total === 0;
    els.empty.hidden = visible.length !== 0;
    if (emptyCatalog) {
      els.emptyTitle.textContent = '目录里还没有技能';
      els.emptyText.textContent = 'catalog.json 里暂时没有技能条目，稍后再刷新看看。';
      els.emptyReset.hidden = true;
    } else {
      els.emptyTitle.textContent = '没有找到匹配的技能';
      els.emptyText.textContent = '换个关键词，或者清除筛选看看全部技能。';
      els.emptyReset.hidden = false;
    }
  }

  function resetFilters() {
    state.query = '';
    state.activeTag = '';
    els.search.value = '';
    applyFilters();
    els.search.focus();
  }

  /* ---------- cards ---------- */

  function renderSkills(skills) {
    els.grid.innerHTML = '';
    var fragment = document.createDocumentFragment();
    skills.forEach(function (skill) {
      fragment.appendChild(buildCard(skill));
    });
    els.grid.appendChild(fragment);
  }

  function buildCard(skill) {
    var card = el('article', 'skill-card');
    card.dataset.id = skill.id;

    var head = el('div', 'card-head');
    var icon = el('span', 'card-icon', skill.icon || '🧩');
    icon.setAttribute('aria-hidden', 'true');
    head.appendChild(icon);

    var titleWrap = el('div', 'card-title-wrap');
    titleWrap.appendChild(el('h3', 'card-title', skill.name));
    titleWrap.appendChild(el('p', 'card-meta', (skill.author || '未署名') + ' · v' + (skill.version || '1.0.0')));
    head.appendChild(titleWrap);
    card.appendChild(head);

    card.appendChild(el('p', 'card-desc', skill.description || '这个技能还没有填写简介。'));

    var perms = readPermissions(skill);
    var permRow = el('div', 'card-perms');
    var writable = skill.readonly === false || perms.canWrite;
    permRow.appendChild(el('span', 'pill ' + (writable ? 'pill-write' : 'pill-read'), writable ? '可写本周任务' : '只读'));
    card.appendChild(permRow);

    var socketText;
    if (perms.readSockets.length) {
      socketText = '读取：' + perms.readSockets.map(socketLabel).join('、');
    } else {
      socketText = '不读取本机数据';
    }
    card.appendChild(el('p', 'card-sockets', socketText));

    if (skill.tags.length) {
      var tagRow = el('div', 'card-tags');
      skill.tags.forEach(function (tag) {
        tagRow.appendChild(el('span', 'tag', tag));
      });
      card.appendChild(tagRow);
    }

    var actions = el('div', 'card-actions');
    var copyLinkButton = el('button', 'btn btn-primary btn-sm', '复制安装链接');
    copyLinkButton.type = 'button';
    copyLinkButton.dataset.action = 'copy-link';
    copyLinkButton.dataset.id = skill.id;
    actions.appendChild(copyLinkButton);

    actions.appendChild(makeDownloadLink(skill, 'btn btn-ghost btn-sm'));

    var detailButton = el('button', 'btn btn-ghost btn-sm', '详情');
    detailButton.type = 'button';
    detailButton.dataset.action = 'detail';
    detailButton.dataset.id = skill.id;
    actions.appendChild(detailButton);

    card.appendChild(actions);
    return card;
  }

  /* ---------- detail dialog ---------- */

  function openDetail(skill) {
    state.detailSeq += 1;
    state.detailSkill = skill;
    els.detailIcon.textContent = skill.icon || '🧩';
    els.detailTitle.textContent = skill.name;
    els.detailMeta.textContent = (skill.author || '未署名') + ' · v' + (skill.version || '1.0.0') + ' · ' + skill.id;
    els.detailFeedback.textContent = '';

    var href = packageUrl(skill);
    if (href) {
      els.detailDownload.href = href;
      els.detailDownload.download = downloadName(skill);
      els.detailDownload.classList.remove('is-disabled');
      els.detailDownload.removeAttribute('aria-disabled');
    } else {
      els.detailDownload.removeAttribute('href');
      els.detailDownload.setAttribute('aria-disabled', 'true');
      els.detailDownload.classList.add('is-disabled');
    }

    els.detailBody.innerHTML = '';
    var loading = el('div', 'dialog-loading');
    loading.appendChild(el('span', 'spinner'));
    loading.appendChild(el('span', '', '正在读取技能包…'));
    els.detailBody.appendChild(loading);

    if (!els.dialog.open) {
      if (typeof els.dialog.showModal === 'function') els.dialog.showModal();
      else els.dialog.setAttribute('open', '');
    }
    document.body.classList.add('modal-open');

    loadDetail(skill, state.detailSeq);
  }

  function closeDetail() {
    state.detailSeq += 1;
    state.detailSkill = null;
    els.detailFeedback.textContent = '';
    if (els.dialog.open) {
      if (typeof els.dialog.close === 'function') els.dialog.close();
      else els.dialog.removeAttribute('open');
    }
    document.body.classList.remove('modal-open');
  }

  function extractSkill(data) {
    if (!data || typeof data !== 'object') return null;
    if (data.format === 'learnskill-package/v1' && data.skill && typeof data.skill === 'object') return data.skill;
    if (data.schema === 'learn-skill/v1') return data;
    return null;
  }

  async function loadDetail(skill, seq) {
    try {
      var packageSkill = state.packageCache.get(skill.id);
      if (!packageSkill) {
        var href = packageUrl(skill);
        if (!href) throw new Error('目录里的技能包路径无效');
        var res = await fetch(href, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        packageSkill = extractSkill(data);
        if (!packageSkill) throw new Error('不是 learnskill-package/v1 技能包');
        state.packageCache.set(skill.id, packageSkill);
      }
      if (seq !== state.detailSeq) return;
      renderDetail(skill, packageSkill);
    } catch (error) {
      if (seq !== state.detailSeq) return;
      els.detailBody.innerHTML = '';
      var section = el('section', 'detail-section');
      section.appendChild(el('h3', '', '读取失败'));
      section.appendChild(el('p', '', '无法读取技能包详情' + (error && error.message ? '（' + error.message + '）' : '') + '。'));
      section.appendChild(el('p', 'detail-note', '仍可点击下方「下载技能包」拿到文件。'));
      els.detailBody.appendChild(section);
    }
  }

  function detailSection(title) {
    var section = el('section', 'detail-section');
    section.appendChild(el('h3', '', title));
    return section;
  }

  function renderDetail(catalogSkill, skill) {
    els.detailTitle.textContent = skill.name || catalogSkill.name;
    els.detailMeta.textContent = (skill.author || catalogSkill.author || '未署名') + ' · v' +
      (skill.version || catalogSkill.version || '1.0.0') + ' · ' + (skill.id || catalogSkill.id);
    els.detailBody.innerHTML = '';

    var description = skill.description || catalogSkill.description;
    if (description) {
      var descSection = detailSection('简介');
      descSection.appendChild(el('p', 'detail-desc', description));
      els.detailBody.appendChild(descSection);
    }

    var perms = readPermissions(skill);
    var permSection = detailSection('权限');
    var chips = el('div', 'detail-chips');
    if (perms.readSockets.length) {
      perms.readSockets.forEach(function (socket) {
        chips.appendChild(el('span', 'pill pill-read', '读取 · ' + socketLabel(socket)));
      });
    } else {
      chips.appendChild(el('span', 'pill pill-read', '不读取本机数据'));
    }
    if (perms.canWrite) {
      chips.appendChild(el('span', 'pill pill-write', '可写 · 本周任务'));
    }
    permSection.appendChild(chips);
    if (perms.canWrite) {
      permSection.appendChild(el('p', 'detail-note', '写入本周任务前，App 一定会先让你确认；只读技能不能写任何数据。'));
    } else if (!perms.readSockets.length) {
      permSection.appendChild(el('p', 'detail-note', '这个技能只使用你填写的内容和 AI 对话，不读取也不写入本机学习数据。'));
    } else {
      permSection.appendChild(el('p', 'detail-note', '只读：不会修改你的错题、考试、知识点或计划。'));
    }
    els.detailBody.appendChild(permSection);

    var inputs = Array.isArray(skill.inputs) ? skill.inputs : [];
    if (inputs.length) {
      var inputSection = detailSection('要你填什么（' + inputs.length + ' 项）');
      var list = el('ul', 'input-list');
      inputs.forEach(function (input, index) {
        if (!input || typeof input !== 'object') return;
        var item = el('li');
        item.appendChild(el('strong', '', input.label || input.id || ('输入 ' + (index + 1))));
        var bits = [INPUT_TYPE_LABELS[input.type] || '单行文本'];
        if (input.required) bits.push('必填');
        if (input.default) bits.push('默认：' + input.default);
        item.appendChild(el('p', 'input-note', bits.join(' · ')));
        if (input.type === 'select') {
          var options = input.options === 'subjects'
            ? '由 App 当前科目列表生成'
            : (Array.isArray(input.options) ? input.options.join(' / ') : '');
          if (options) item.appendChild(el('p', 'input-note', '选项：' + options));
        }
        list.appendChild(item);
      });
      if (list.children.length) inputSection.appendChild(list);
      else inputSection.appendChild(el('p', 'detail-note', '这个技能不需要填写任何内容。'));
      els.detailBody.appendChild(inputSection);
    } else {
      var noneInputSection = detailSection('要你填什么');
      noneInputSection.appendChild(el('p', 'detail-note', '这个技能不需要填写任何内容，直接运行即可。'));
      els.detailBody.appendChild(noneInputSection);
    }

    if (skill.systemPrompt) {
      var systemSection = detailSection('系统提示词');
      systemSection.appendChild(el('pre', 'prompt', skill.systemPrompt));
      els.detailBody.appendChild(systemSection);
    }

    if (skill.prompt) {
      var promptSection = detailSection('提示词');
      promptSection.appendChild(el('pre', 'prompt', skill.prompt));
      promptSection.appendChild(el('p', 'detail-note', '提示词只用于 AI 对话，不会在 App 里执行代码。'));
      els.detailBody.appendChild(promptSection);
    }

    var fileSection = detailSection('技能包');
    fileSection.appendChild(el('p', 'detail-note', '文件：' + (packageUrl(catalogSkill) || '—') + ' · id：' + (skill.id || catalogSkill.id)));
    els.detailBody.appendChild(fileSection);
  }

  /* ---------- copy / toast ---------- */

  function installLink(skill) {
    var href = packageUrl(skill);
    if (!href) return '';
    try { return new URL(href, location.href).href; } catch (error) { return href; }
  }

  function installText(skill) {
    var name = skill.name || skill.id;
    var link = installLink(skill);
    return [
      '在 AI 学习手账中安装「' + name + '」（' + (skill.author || '未署名') + ' · v' + (skill.version || '1.0.0') + '）：',
      link ? ('1. 复制安装链接：' + link) : '1. 复制技能包链接',
      '2. 打开 App → AI 助手 → 🧩 技能库 → 我的技能',
      '3. 粘贴链接 → 点「安装」',
      '4. 同一个 id 再导入即更新；当前 App 最多 6 个自定义技能'
    ].join('\n');
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        /* fall through to the textarea fallback */
      }
    }
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'copy-helper';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (error) {
      ok = false;
    }
    textarea.remove();
    return ok;
  }

  function flashButton(button, text) {
    if (!button.dataset.label) button.dataset.label = button.textContent;
    button.textContent = text;
    if (button.dataset.timer) clearTimeout(Number(button.dataset.timer));
    button.dataset.timer = String(setTimeout(function () {
      if (button.isConnected) button.textContent = button.dataset.label;
    }, 1600));
  }

  function toast(message) {
    clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    state.toastTimer = setTimeout(function () {
      els.toast.hidden = true;
    }, 2600);
  }

  async function copyInstall(skill, button, inDialog) {
    var ok = await copyText(installText(skill));
    if (inDialog) {
      els.detailFeedback.textContent = ok
        ? '已复制安装说明，发到手机后按步骤安装即可。'
        : '复制失败，请手动长按选择说明文字，或检查浏览器剪贴板权限。';
    } else if (ok) {
      flashButton(button, '已复制 ✓');
      toast('已复制「' + (skill.name || skill.id) + '」的安装说明');
    } else {
      toast('复制失败，请检查浏览器剪贴板权限后重试');
    }
  }

  async function copyLink(skill, button, inDialog) {
    var link = installLink(skill);
    if (!link) {
      if (inDialog) els.detailFeedback.textContent = '这个技能没有可用的技能包链接。';
      else toast('这个技能没有可用的技能包链接');
      return;
    }
    var ok = await copyText(link);
    if (inDialog) {
      els.detailFeedback.textContent = ok
        ? '已复制安装链接；在 App 的「我的技能」粘贴 → 安装。'
        : '复制失败，请手动复制：' + link;
    } else if (ok) {
      flashButton(button, '已复制 ✓');
      toast('已复制「' + (skill.name || skill.id) + '」的安装链接');
    } else {
      toast('复制失败，请检查浏览器剪贴板权限后重试');
    }
  }

  /* ---------- events ---------- */

  function bindEvents() {
    els.search.addEventListener('input', function () {
      state.query = els.search.value;
      applyFilters();
    });

    els.clearFilters.addEventListener('click', resetFilters);

    els.tagFilters.addEventListener('click', function (event) {
      var button = event.target.closest('.tag-chip');
      if (!button) return;
      state.activeTag = button.dataset.tag || '';
      applyFilters();
    });

    document.addEventListener('click', function (event) {
      var target = event.target.closest('[data-action]');
      if (!target) return;
      var action = target.dataset.action;

      if (action === 'retry') {
        loadCatalog();
      } else if (action === 'reset') {
        resetFilters();
      } else if (action === 'detail') {
        var detailSkill = state.byId.get(target.dataset.id);
        if (detailSkill) openDetail(detailSkill);
      } else if (action === 'copy-link') {
        var linkSkill = state.byId.get(target.dataset.id);
        if (linkSkill) copyLink(linkSkill, target, false);
      } else if (action === 'copy-link-detail') {
        if (state.detailSkill) copyLink(state.detailSkill, target, true);
      } else if (action === 'copy-install') {
        var installSkill = state.byId.get(target.dataset.id);
        if (installSkill) copyInstall(installSkill, target, false);
      } else if (action === 'copy-detail') {
        if (state.detailSkill) copyInstall(state.detailSkill, target, true);
      } else if (action === 'close-detail') {
        closeDetail();
      }
    });

    els.dialog.addEventListener('click', function (event) {
      if (event.target === els.dialog) closeDetail();
    });

    els.dialog.addEventListener('close', function () {
      document.body.classList.remove('modal-open');
      state.detailSeq += 1;
      state.detailSkill = null;
      els.detailFeedback.textContent = '';
    });
  }

  function init() {
    els = {
      search: $('search'),
      clearFilters: $('clear-filters'),
      tagFilters: $('tag-filters'),
      summary: $('summary'),
      grid: $('skill-list'),
      empty: $('empty'),
      emptyTitle: $('empty').querySelector('h2'),
      emptyText: $('empty').querySelector('p'),
      emptyReset: $('empty').querySelector('[data-action="reset"]'),
      error: $('load-error'),
      errorDetail: $('error-detail'),
      errorHint: $('error-hint'),
      updated: $('catalog-updated'),
      count: $('catalog-count'),
      dialog: $('detail-dialog'),
      detailIcon: $('detail-icon'),
      detailTitle: $('detail-title'),
      detailMeta: $('detail-meta'),
      detailBody: $('detail-body'),
      detailDownload: $('detail-download'),
      detailCopy: $('detail-copy'),
      detailFeedback: $('detail-feedback'),
      toast: $('toast')
    };

    bindEvents();
    loadCatalog();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
