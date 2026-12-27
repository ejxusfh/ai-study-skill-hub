/* 静态技能目录 · 无头 Edge 全流程测试
 * 用法：node tests/ui.js
 * 测已部署站点：HUB_URL=https://你的站点 node tests/ui.js
 * 需要本机有 Microsoft Edge；默认会自动启动本地静态服务器和无头浏览器。
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { createServer } = require('../tools/serve.js');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const REMOTE_URL = (process.env.HUB_URL || '').trim().replace(/\/+$/, '');
const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8').replace(/^\uFEFF/, ''));
const skills = catalog.skills;
const skillCount = skills.length;
const firstSkill = skills[0];
const firstPackageData = JSON.parse(fs.readFileSync(path.join(ROOT, firstSkill.package), 'utf8').replace(/^\uFEFF/, ''));
const firstSkillDetail = firstPackageData.skill || firstPackageData;
const SOCKET_LABELS = {
  records: '错题记录',
  exams: '考试档案',
  knowledge: '知识点',
  plans: '计划与本周任务',
  'write.weekTasks': '写本周任务'
};
const INPUT_TYPE_LABELS = {
  text: '单行文本',
  textarea: '多行文本',
  select: '下拉选择'
};
const allTags = [];
skills.forEach((skill) => {
  (Array.isArray(skill.tags) ? skill.tags : []).forEach((tag) => {
    if (!allTags.includes(tag)) allTags.push(tag);
  });
});
const writableCount = skills.filter((skill) => skill.readonly === false).length;
const readonlyCount = skillCount - writableCount;
const defaultSummary = '共 ' + skillCount + ' 个技能 · 只读 ' + readonlyCount + ' 个' +
  (writableCount ? ' · 可写 ' + writableCount + ' 个' : '');

function expectedDownloadName(skill) {
  const base = String(skill.name || skill.id || 'skill').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return (base || 'skill') + '.learnskill.json';
}

function expectedSocketText(skill) {
  const sockets = Array.isArray(skill.sockets) ? skill.sockets : [];
  const read = sockets.filter((socket) => socket !== 'write.weekTasks');
  return read.length ? '读取：' + read.map((socket) => SOCKET_LABELS[socket] || socket).join('、') : '不读取本机数据';
}

function findUniqueSearch() {
  for (const skill of skills) {
    for (const term of [skill.id, skill.name]) {
      if (!term) continue;
      const needle = String(term).toLowerCase();
      const matches = skills.filter((other) => {
        const haystack = [other.id, other.name, other.author, other.description]
          .concat(Array.isArray(other.tags) ? other.tags : []).join(' ').toLowerCase();
        return haystack.includes(needle);
      });
      if (matches.length === 1 && matches[0].id === skill.id) return { term: String(term), skill };
    }
  }
  return { term: firstSkill.id, skill: firstSkill };
}

function findTagFilter() {
  for (const tag of allTags) {
    const matches = skills.filter((skill) => Array.isArray(skill.tags) && skill.tags.includes(tag));
    if (matches.length === 1) return { tag, matches };
  }
  if (!allTags.length) return null;
  const tag = allTags[0];
  return { tag, matches: skills.filter((skill) => Array.isArray(skill.tags) && skill.tags.includes(tag)) };
}

const searchTest = findUniqueSearch();
const tagTest = findTagFilter();
const detailReadSockets = (Array.isArray(firstSkillDetail.sockets) ? firstSkillDetail.sockets : [])
  .filter((socket) => socket !== 'write.weekTasks');
const expectedDetailChips = (detailReadSockets.length
  ? detailReadSockets.map((socket) => '读取 · ' + (SOCKET_LABELS[socket] || socket))
  : ['不读取本机数据']).concat(
  firstSkillDetail.write && firstSkillDetail.write.target === 'weekTasks' ? ['可写 · 本周任务'] : []
);
const detailInputs = Array.isArray(firstSkillDetail.inputs) ? firstSkillDetail.inputs : [];
const expectedDetailMeta = (firstSkillDetail.author || firstSkill.author || '未署名') + ' · v' +
  (firstSkillDetail.version || firstSkill.version || '1.0.0') + ' · ' + (firstSkillDetail.id || firstSkill.id);
const expectedPromptCount = (firstSkillDetail.systemPrompt ? 1 : 0) + (firstSkillDetail.prompt ? 1 : 0);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error('断言失败：' + message);
}

function findEdge() {
  const found = EDGE_CANDIDATES.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('找不到 Microsoft Edge，可通过 EDGE_PATH 指定 msedge.exe 路径');
  return found;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForJson(url, timeoutMs) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (error) {
      lastError = error;
    }
    await sleep(200);
  }
  throw new Error('等待调试端口超时：' + (lastError && lastError.message));
}

function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener('open', () => resolve(ws), { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket 连接失败')), { once: true });
  });
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });

  const server = REMOTE_URL ? null : createServer(ROOT);
  let baseUrl = REMOTE_URL;
  if (server) {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = 'http://127.0.0.1:' + server.address().port;
  }
  console.log('测试目标：' + (REMOTE_URL || baseUrl));

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-hub-edge-'));
  const debugPort = await getFreePort();
  const edge = spawn(findEdge(), [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--remote-debugging-port=' + debugPort,
    '--remote-allow-origins=*',
    '--user-data-dir=' + profileDir,
    '--window-size=1280,900',
    'about:blank'
  ], { stdio: 'ignore' });

  let pageWs;
  let pageTarget;
  let browserWs;
  let send;
  let evalJs;
  const pageErrors = [];

  try {
    const targets = await waitForJson('http://127.0.0.1:' + debugPort + '/json/list', 15000);
    pageTarget = targets.find((target) => target.type === 'page');
    if (!pageTarget) throw new Error('没有可用的 page target');

    pageWs = await connectWebSocket(pageTarget.webSocketDebuggerUrl);
    let seq = 0;
    const pending = new Map();

    pageWs.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (message.id && pending.has(message.id)) {
        const handlers = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) handlers.reject(new Error(message.error.message));
        else handlers.resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        pageErrors.push('console.error: ' + (message.params.args || []).map((arg) => arg.value || arg.description || '').join(' '));
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        pageErrors.push('exception: ' + ((details.exception && (details.exception.description || details.exception.value)) || details.text));
      }
    });

    send = (method, params) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      pageWs.send(JSON.stringify({ id, method, params: params || {} }));
    });

    evalJs = async (expression) => {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true
      });
      if (result.exceptionDetails) {
        throw new Error('页面 JS 异常：' + ((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || result.exceptionDetails.text));
      }
      return result.result.value;
    };

    const waitFor = async (expression, timeout, label) => {
      const start = Date.now();
      while (Date.now() - start < (timeout || 8000)) {
        try {
          if (await evalJs(expression)) return;
        } catch (error) {
          /* 页面切换期间可能短暂取不到 DOM */
        }
        await sleep(150);
      }
      throw new Error('等待超时：' + (label || expression));
    };

    const setViewport = async (width, height, mobile) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile: !!mobile
      });
      await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile });
    };

    const navigate = async (url, label) => {
      await send('Page.navigate', { url });
      await sleep(500);
      await waitFor('document.readyState === "complete"', 8000, label || '页面加载');
    };

    const reload = async () => {
      await send('Page.reload', { ignoreCache: true });
      await sleep(500);
    };

    const shot = async (name, fullPage) => {
      const params = { format: 'png', captureBeyondViewport: !!fullPage };
      if (fullPage) {
        const metrics = await send('Page.getLayoutMetrics');
        const size = metrics.cssContentSize || metrics.contentSize;
        params.clip = {
          x: 0,
          y: 0,
          width: Math.ceil(size.width),
          height: Math.ceil(size.height),
          scale: 1
        };
      }
      const result = await send('Page.captureScreenshot', params);
      fs.writeFileSync(path.join(SHOTS, name), Buffer.from(result.data, 'base64'));
      console.log('  截图：tests/shots/' + name);
    };

    const clickCardAction = async (action, index) => {
      const clicked = await evalJs(`(() => {
        const cards = document.querySelectorAll('.skill-card');
        const card = cards[${index || 0}];
        if (!card) return false;
        const button = card.querySelector('[data-action="${action}"]');
        if (!button) return false;
        button.click();
        return true;
      })()`);
      assert(clicked, '找不到卡片按钮：' + action);
    };

    const setSearch = async (value) => {
      await evalJs(`(() => {
        const input = document.getElementById('search');
        input.value = ${JSON.stringify(value)};
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');

    /* ---------- 1. 首屏 ---------- */
    console.log('== 1. 手机首屏（390×844） ==');
    await setViewport(390, 844, true);
    await navigate(baseUrl + '/index.html', '目录首屏');
    await waitFor('document.querySelectorAll(".skill-card").length === ' + skillCount, 8000, skillCount + ' 个技能卡片');

    const initial = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('.skill-card')];
      const chips = [...document.querySelectorAll('.tag-chip')];
      return {
        title: document.title,
        names: cards.map((card) => card.querySelector('.card-title').textContent),
        summary: document.getElementById('summary').textContent,
        busy: document.getElementById('skill-list').getAttribute('aria-busy'),
        updated: document.getElementById('catalog-updated').textContent,
        count: document.getElementById('catalog-count').textContent,
        chipCount: chips.length,
        chipLabels: chips.map((chip) => chip.textContent),
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        emptyHidden: document.getElementById('empty').hidden,
        errorHidden: document.getElementById('load-error').hidden,
        cards: cards.map((card) => ({
          name: card.querySelector('.card-title').textContent,
          meta: card.querySelector('.card-meta').textContent,
          pills: [...card.querySelectorAll('.pill')].map((node) => node.textContent),
          sockets: card.querySelector('.card-sockets').textContent,
          downloadHref: card.querySelector('a[download]').getAttribute('href'),
          downloadName: card.querySelector('a[download]').getAttribute('download'),
          actions: [...card.querySelectorAll('button')].map((button) => button.textContent)
        }))
      };
    })()`);

    assert(initial.title === 'AI 学习手账 · 技能目录', '页面标题');
    assert(initial.names.join('|') === skills.map((skill) => skill.name).join('|'), '技能顺序或名称');
    assert(initial.summary === defaultSummary, '摘要：' + initial.summary);
    assert(initial.busy === 'false', 'aria-busy 应为 false');
    assert(initial.updated === String(catalog.updatedAt), '目录更新日期');
    assert(initial.count === String(skillCount), '页脚技能数量');
    assert(initial.chipCount === allTags.length + 1, '标签筛选数量应为 ' + (allTags.length + 1) + '，实际 ' + initial.chipCount);
    assert(initial.chipLabels[0] === '全部', '第一个标签应为全部');
    assert(initial.overflow <= 0, '手机首屏出现横向滚动：' + initial.overflow);
    assert(initial.emptyHidden && initial.errorHidden, '首屏不应显示空状态或错误状态');
    initial.cards.forEach((card, index) => {
      const skill = skills[index];
      assert(card.name === skill.name, '卡片名称：' + card.name);
      assert(card.meta === (skill.author || '未署名') + ' · v' + (skill.version || '1.0.0'), '作者与版本显示：' + card.meta);
      assert(card.pills.includes(skill.readonly ? '只读' : '可写本周任务'), '权限徽标：' + card.name);
      assert(card.sockets === expectedSocketText(skill), '数据权限文字：' + card.name + ' → ' + card.sockets);
      assert(card.downloadHref === skill.package, '下载路径：' + card.name);
      assert(card.downloadName === expectedDownloadName(skill), '下载文件名：' + card.name);
      assert(card.actions.join('|') === '详情|复制安装说明', '每张卡片都应有详情与复制按钮');
    });

    const downloads = await evalJs(`(async () => {
      const links = [...document.querySelectorAll('.skill-card a[download]')];
      const results = [];
      for (const link of links) {
        const response = await fetch(link.href);
        const data = await response.json();
        results.push({
          href: link.getAttribute('href'),
          status: response.status,
          format: data.format,
          id: data.skill && data.skill.id
        });
      }
      return results;
    })()`);
    assert(downloads.length === skillCount, '应有 ' + skillCount + ' 个下载链接');
    downloads.forEach((download, index) => {
      const skill = skills[index];
      assert(download.href === skill.package, download.href + ' 路径应为 ' + skill.package);
      assert(download.status === 200, download.href + ' 应返回 200');
      assert(download.format === 'learnskill-package/v1', download.href + ' 技能包格式');
      assert(download.id === skill.id, download.href + ' id 应为 ' + skill.id);
    });
    console.log('  ' + skillCount + ' 个技能包均可下载且格式正确');

    await shot('01-mobile-full.png', true);
    await shot('02-mobile-viewport.png', false);

    /* ---------- 2. 320 宽不横向滚动 ---------- */
    console.log('== 2. 320 宽窄屏检查 ==');
    await setViewport(320, 720, true);
    await sleep(300);
    const narrow = await evalJs(`({
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      cardWidth: document.querySelector('.skill-card').getBoundingClientRect().width,
      buttons: [...document.querySelectorAll('.skill-card')[0].querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().width))
    })`);
    assert(narrow.overflow <= 0, '320 宽出现横向滚动：' + narrow.overflow);
    assert(narrow.cardWidth > 250 && narrow.cardWidth < 320, '320 宽卡片宽度异常：' + narrow.cardWidth);
    console.log('  320 宽无横向滚动，卡片宽 ' + Math.round(narrow.cardWidth) + 'px');

    await setViewport(390, 844, true);
    await sleep(200);

    /* ---------- 3. 搜索、空状态、重置 ---------- */
    console.log('== 3. 搜索 / 空状态 / 重置 ==');
    await setSearch(searchTest.term);
    await waitFor('document.querySelectorAll(".skill-card").length === 1', 4000, '搜索唯一技能');
    const searchResult = await evalJs(`({
      name: document.querySelector('.card-title').textContent,
      summary: document.getElementById('summary').textContent,
      clearHidden: document.getElementById('clear-filters').hidden,
      emptyHidden: document.getElementById('empty').hidden
    })`);
    assert(searchResult.name === searchTest.skill.name, '搜索「' + searchTest.term + '」的结果');
    assert(searchResult.summary === '筛选结果：1 / ' + skillCount + ' 个技能', '搜索后的摘要');
    assert(searchResult.clearHidden === false, '有筛选时应显示清除筛选');
    assert(searchResult.emptyHidden === true, '有结果时不应显示空状态');

    await setSearch('不存在的技能xyz');
    await waitFor('document.querySelectorAll(".skill-card").length === 0 && !document.getElementById("empty").hidden', 4000, '空状态');
    const empty = await evalJs(`({
      title: document.querySelector('#empty h2').textContent,
      summary: document.getElementById('summary').textContent,
      clearHidden: document.getElementById('clear-filters').hidden,
      resetVisible: !document.querySelector('#empty [data-action="reset"]').hidden
    })`);
    assert(empty.title === '没有找到匹配的技能', '空状态标题');
    assert(empty.summary === '筛选结果：0 / ' + skillCount + ' 个技能', '空状态摘要');
    assert(empty.clearHidden === false, '空状态应显示清除筛选');
    assert(empty.resetVisible, '空状态应显示查看全部技能按钮');

    await evalJs('document.querySelector("#empty [data-action=\\"reset\\"]").click()');
    await waitFor('document.querySelectorAll(".skill-card").length === ' + skillCount, 4000, '重置筛选');
    const resetState = await evalJs(`({
      searchValue: document.getElementById('search').value,
      summary: document.getElementById('summary').textContent,
      emptyHidden: document.getElementById('empty').hidden,
      clearHidden: document.getElementById('clear-filters').hidden
    })`);
    assert(resetState.searchValue === '', '重置应清空搜索框');
    assert(resetState.summary === defaultSummary, '重置后的摘要');
    assert(resetState.emptyHidden && resetState.clearHidden, '重置后应隐藏空状态和清除按钮');
    console.log('  搜索、空状态、重置均正常');

    /* ---------- 4. 标签筛选 ---------- */
    if (tagTest) {
      console.log('== 4. 标签筛选 ==');
      const tagClick = await evalJs(`(() => {
        const chip = [...document.querySelectorAll('.tag-chip')].find((button) => button.textContent === ${JSON.stringify(tagTest.tag)});
        if (!chip) return false;
        chip.click();
        return true;
      })()`);
      assert(tagClick, '找不到标签：' + tagTest.tag);
      await waitFor('document.querySelectorAll(".skill-card").length === ' + tagTest.matches.length, 4000, '标签筛选');
      const tagResult = await evalJs(`({
        names: [...document.querySelectorAll('.card-title')].map((node) => node.textContent),
        summary: document.getElementById('summary').textContent,
        pressed: [...document.querySelectorAll('.tag-chip')].filter((chip) => chip.getAttribute('aria-pressed') === 'true').map((chip) => chip.textContent)
      })`);
      assert(
        tagResult.names.join('|') === tagTest.matches.map((skill) => skill.name).join('|'),
        '标签「' + tagTest.tag + '」的结果：' + tagResult.names.join('|')
      );
      assert(tagResult.summary === '筛选结果：' + tagTest.matches.length + ' / ' + skillCount + ' 个技能', '标签筛选摘要');
      assert(tagResult.pressed.join('|') === tagTest.tag, '标签的 aria-pressed：' + tagResult.pressed.join('|'));

      await evalJs(`(() => {
        [...document.querySelectorAll('.tag-chip')].find((button) => button.textContent === '全部').click();
        return true;
      })()`);
      await waitFor('document.querySelectorAll(".skill-card").length === ' + skillCount, 4000, '全部标签');
      console.log('  标签筛选正常');
    } else {
      console.log('== 4. 标签筛选（跳过：目录没有标签） ==');
    }

    /* ---------- 5. 复制安装说明 ---------- */
    console.log('== 5. 复制安装说明 ==');
    const clipboardStub = await evalJs(`(() => {
      window.__copied = null;
      const fake = { writeText: async (text) => { window.__copied = text; } };
      try {
        Object.defineProperty(navigator, 'clipboard', { value: fake, configurable: true });
        return { ok: true, secure: window.isSecureContext };
      } catch (error) {
        try {
          navigator.clipboard.writeText = async (text) => { window.__copied = text; };
          return { ok: true, fallback: true, secure: window.isSecureContext };
        } catch (error2) {
          return { ok: false, error: String(error2) };
        }
      }
    })()`);
    assert(clipboardStub.ok, '无法注入剪贴板桩：' + clipboardStub.error);
    await clickCardAction('copy-install', 0);
    await waitFor('window.__copied !== null', 4000, '复制安装说明');
    const copied = await evalJs(`({
      text: window.__copied,
      toastHidden: document.getElementById('toast').hidden,
      toastText: document.getElementById('toast').textContent,
      buttonText: document.querySelector('.skill-card [data-action="copy-install"]').textContent
    })`);
    assert(copied.text.includes(firstSkill.name), '复制的文本应包含技能名');
    assert(copied.text.includes('从文件安装技能'), '复制的文本应包含安装步骤');
    assert(copied.text.includes(expectedDownloadName(firstSkill)), '复制的文本应包含文件名');
    assert(copied.toastHidden === false && copied.toastText.includes('已复制'), '复制后的提示');
    assert(copied.buttonText === '已复制 ✓', '复制按钮的短暂反馈');
    console.log('  安装说明文本正确，Toast 正常');

    /* ---------- 6. 详情弹窗 ---------- */
    console.log('== 6. 技能详情弹窗 ==');
    await clickCardAction('detail', 0);
    await waitFor('document.getElementById("detail-dialog").open', 4000, '详情弹窗打开');
    await waitFor('document.querySelectorAll("#detail-body .prompt").length >= 1', 6000, '详情内容加载');
    const detail = await evalJs(`({
      open: document.getElementById('detail-dialog').open,
      title: document.getElementById('detail-title').textContent,
      meta: document.getElementById('detail-meta').textContent,
      icon: document.getElementById('detail-icon').textContent,
      chips: [...document.querySelectorAll('#detail-body .pill')].map((node) => node.textContent),
      inputText: [...document.querySelectorAll('#detail-body .input-list li')].map((node) => node.textContent),
      bodyText: document.getElementById('detail-body').textContent,
      prompts: [...document.querySelectorAll('#detail-body .prompt')].map((node) => node.textContent.length),
      downloadHref: document.getElementById('detail-download').getAttribute('href'),
      downloadName: document.getElementById('detail-download').getAttribute('download'),
      bodyLocked: document.body.classList.contains('modal-open'),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    })`);
    assert(detail.open, '弹窗应处于打开状态');
    assert(detail.title === (firstSkillDetail.name || firstSkill.name), '详情标题');
    assert(detail.meta === expectedDetailMeta, '详情元信息：' + detail.meta);
    assert(detail.icon === firstSkill.icon, '详情图标');
    assert(detail.chips.join('|') === expectedDetailChips.join('|'), '详情权限：' + detail.chips.join('|'));
    if (detailInputs.length) {
      const firstInput = detailInputs[0];
      assert(detail.inputText.length === detailInputs.length, '详情输入项数量');
      assert(
        detail.inputText[0].includes(firstInput.label || firstInput.id),
        '详情应显示输入项：' + detail.inputText[0]
      );
      assert(
        detail.inputText[0].includes(INPUT_TYPE_LABELS[firstInput.type] || '单行文本'),
        '详情应显示输入类型：' + detail.inputText[0]
      );
    } else {
      assert(detail.inputText.length === 0, '无输入项的技能不应出现输入列表');
      assert(detail.bodyText.includes('这个技能不需要填写任何内容'), '无输入项时应显示说明');
    }
    assert(detail.prompts.length === expectedPromptCount, '详情应显示 ' + expectedPromptCount + ' 段提示词');
    assert(detail.downloadHref === firstSkill.package, '详情下载路径');
    assert(detail.downloadName === expectedDownloadName(firstSkill), '详情下载文件名');
    assert(detail.bodyLocked, '弹窗打开时 body 应锁定滚动');
    assert(detail.overflow <= 0, '弹窗打开时出现横向滚动：' + detail.overflow);

    await shot('03-mobile-detail.png', false);

    const beforeDetailCopy = await evalJs('window.__copied = null; true');
    assert(beforeDetailCopy, '重置剪贴板记录');
    await evalJs('document.getElementById("detail-copy").click()');
    await waitFor('document.getElementById("detail-feedback").textContent.length > 0', 4000, '详情内复制反馈');
    const detailCopy = await evalJs(`({
      copied: window.__copied,
      feedback: document.getElementById('detail-feedback').textContent
    })`);
    assert(detailCopy.copied && detailCopy.copied.includes(firstSkill.name), '详情内复制内容');
    assert(detailCopy.feedback.includes('已复制'), '详情内复制反馈');

    await evalJs('document.querySelector("#detail-dialog [data-action=\\"close-detail\\"]").click()');
    await waitFor('!document.getElementById("detail-dialog").open', 3000, '详情弹窗关闭');
    const afterClose = await evalJs(`({
      bodyLocked: document.body.classList.contains('modal-open'),
      focusId: document.activeElement && document.activeElement.id
    })`);
    assert(afterClose.bodyLocked === false, '关闭弹窗后应解除滚动锁定');
    console.log('  详情加载、权限、输入项、提示词、下载与关闭均正常');

    /* ---------- 7. 桌面宽度 ---------- */
    console.log('== 7. 桌面宽度（1280×900） ==');
    await waitFor(
      'document.getElementById("toast").hidden && document.querySelector(".skill-card [data-action=\\"copy-install\\"]").textContent === "复制安装说明"',
      5000,
      '复制提示消失'
    );
    await setViewport(1280, 900, false);
    await sleep(300);
    const desktop = await evalJs(`({
      columns: getComputedStyle(document.getElementById('skill-list')).gridTemplateColumns.split(' ').filter(Boolean).length,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      cards: document.querySelectorAll('.skill-card').length
    })`);
    assert(desktop.columns === 4, '桌面应排成 4 列，实际 ' + desktop.columns);
    assert(desktop.overflow <= 0, '桌面出现横向滚动：' + desktop.overflow);
    assert(desktop.cards === skillCount, '桌面应显示 ' + skillCount + ' 个技能');
    await shot('04-desktop-full.png', true);
    await shot('05-desktop-viewport.png', false);
    console.log('  桌面 4 列，无横向滚动');

    /* ---------- 8. 加载失败与重试 ---------- */
    console.log('== 8. 加载失败 / 重试 ==');
    await setViewport(390, 844, false);
    await send('Network.setBlockedURLs', { urls: ['*catalog.json*'] });
    await reload();
    await waitFor('!document.getElementById("load-error").hidden', 8000, '错误状态');
    const errorState = await evalJs(`({
      cards: document.querySelectorAll('.skill-card').length,
      gridChildren: document.getElementById('skill-list').children.length,
      busy: document.getElementById('skill-list').getAttribute('aria-busy'),
      detail: document.getElementById('error-detail').textContent,
      hint: document.getElementById('error-hint').textContent,
      summary: document.getElementById('summary').textContent,
      emptyHidden: document.getElementById('empty').hidden,
      retryVisible: !!document.querySelector('#load-error [data-action="retry"]')
    })`);
    assert(errorState.cards === 0 && errorState.gridChildren === 0, '加载失败时应清空卡片');
    assert(errorState.busy === 'false', '加载失败时 aria-busy 应为 false');
    assert(errorState.detail.includes('无法读取 catalog.json'), '错误文案：' + errorState.detail);
    assert(errorState.hint.includes('catalog.json'), '错误提示应指向 catalog.json');
    assert(errorState.summary === '技能目录读取失败。', '失败时的摘要');
    assert(errorState.emptyHidden, '加载失败时不应显示空状态');
    assert(errorState.retryVisible, '应显示重试按钮');
    await shot('06-mobile-error.png', false);

    await send('Network.setBlockedURLs', { urls: [] });
    await evalJs('document.querySelector("#load-error [data-action=\\"retry\\"]").click()');
    await waitFor('document.querySelectorAll(".skill-card").length === ' + skillCount, 8000, '重试后恢复');
    const recovered = await evalJs(`({
      cards: document.querySelectorAll('.skill-card').length,
      errorHidden: document.getElementById('load-error').hidden,
      summary: document.getElementById('summary').textContent
    })`);
    assert(recovered.cards === skillCount, '重试后应恢复 ' + skillCount + ' 个技能');
    assert(recovered.errorHidden, '重试成功后应隐藏错误状态');
    assert(recovered.summary === defaultSummary, '恢复后的摘要');
    console.log('  失败状态与重试恢复均正常');

    /* ---------- 9. 深色模式 ---------- */
    console.log('== 9. 深色模式 ==');
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }]
    });
    await setViewport(390, 844, true);
    await sleep(300);
    const dark = await evalJs(`({
      bodyBg: getComputedStyle(document.body).backgroundColor,
      cardBg: getComputedStyle(document.querySelector('.skill-card')).backgroundColor,
      cardText: getComputedStyle(document.querySelector('.skill-card .card-title')).color,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    })`);
    assert(dark.bodyBg === 'rgb(13, 19, 32)', '深色模式背景色：' + dark.bodyBg);
    assert(dark.cardBg === 'rgb(21, 29, 47)', '深色模式卡片背景色：' + dark.cardBg);
    assert(dark.cardText === 'rgb(233, 238, 251)', '深色模式卡片文字颜色：' + dark.cardText);
    assert(dark.overflow <= 0, '深色模式出现横向滚动：' + dark.overflow);
    await shot('07-mobile-dark-full.png', true);
    await send('Emulation.setEmulatedMedia', { features: [] });
    console.log('  深色模式颜色与布局正常');

    /* ---------- 10. 页面异常 ---------- */
    console.log('== 10. 控制台异常检查 ==');
    assert(pageErrors.length === 0, '页面出现 JS 错误：\n' + pageErrors.join('\n'));
    console.log('  无控制台错误 / 未捕获异常');

    console.log('\n全部通过：静态技能目录 + ' + skillCount + ' 个技能包 + 手机/桌面/失败/重试流程。');
  } finally {
    try {
      if (pageWs) pageWs.close();
    } catch (error) {
      /* ignore */
    }
    try {
      const version = await fetch('http://127.0.0.1:' + debugPort + '/json/version').then((response) => response.json());
      if (version && version.webSocketDebuggerUrl) {
        browserWs = await connectWebSocket(version.webSocketDebuggerUrl);
        browserWs.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
        await sleep(500);
      }
    } catch (error) {
      /* 调试端口可能已随浏览器关闭 */
    }
    try {
      if (browserWs) browserWs.close();
    } catch (error) {
      /* ignore */
    }
    try {
      edge.kill();
    } catch (error) {
      /* ignore */
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await sleep(400);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      /* 临时目录清理失败不影响测试结果 */
    }
  }
}

main().catch((error) => {
  console.error('\n测试失败：' + error.message);
  process.exitCode = 1;
});
