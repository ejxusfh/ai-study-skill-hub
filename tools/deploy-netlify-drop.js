'use strict';

/* 匿名部署到 Netlify Drop（不需要登录），会输出：
 *   - 线上 Site URL
 *   - catalog.json 地址
 *   - 60 分钟内的认领地址（认领后才能长期保留）
 *
 * 用法：
 *   node tools/deploy-netlify-drop.js --site-only [要部署的目录]     # 只发布页面 + catalog + skills
 *   node tools/deploy-netlify-drop.js [要部署的目录]                # 发布目录内全部文件
 *   node tools/deploy-netlify-drop.js --json [目录]
 *   node tools/deploy-netlify-drop.js --site-only --json [目录]
 *   NETLIFY_AUTH_TOKEN=xxx node tools/deploy-netlify-drop.js [目录] # 部署后自动认领
 *
 * 实现依据 Netlify CLI 27.x 的 Drop API：
 *   POST /drop/token
 *   POST /drop
 *   PUT  /deploys/:deploy_id/files/:path
 *   GET  /sites/:site_id/deploys/:deploy_id
 *   POST /drop/claim（需要账号 token）
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const API_BASE = 'https://api.netlify.com/api/v1';
const USER_AGENT = 'ai-study-skill-hub-deploy/1.0';
const CLAIM_LIMIT_MINUTES = 60;

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const siteOnly = args.includes('--site-only');
const dirArg = args.find((arg) => arg !== '--json' && arg !== '--site-only');
const deployDir = path.resolve(dirArg || ROOT);

const SKIP_DIRS = new Set(['.git', 'node_modules']);
const SKIP_FILES = new Set(['_redirects', '_headers']);
const FORBIDDEN_EXTENSIONS = new Set(['.apk', '.aab', '.p12', '.pfx', '.jks', '.keystore']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  if (jsonMode) {
    console.log(JSON.stringify({ ok: false, error: message }));
  } else {
    console.error('部署失败：' + message);
  }
  process.exit(1);
}

function collectFiles(dir) {
  const files = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile()) {
        if (entry.name.startsWith('.') || SKIP_FILES.has(entry.name)) continue;
        const relative = path.relative(dir, full).split(path.sep).join('/');
        if (siteOnly && !(
          relative === 'index.html' ||
          relative === 'catalog.json' ||
          relative.startsWith('assets/') ||
          relative.startsWith('skills/')
        )) continue;
        if (FORBIDDEN_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) || entry.name.toLowerCase() === 'signer.key') {
          throw new Error('拒绝部署敏感文件：' + relative);
        }
        files.push(full);
      }
    }
  }
  walk(dir);
  return files;
}

function sha1(buffer) {
  return crypto.createHash('sha1').update(buffer).digest('hex');
}

async function request(url, options, label, retries) {
  const attempts = retries == null ? 3 : retries;
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, Object.assign({}, options, {
        signal: AbortSignal.timeout(120000)
      }));
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error((label || '请求') + ' HTTP ' + response.status + (text ? '：' + text.slice(0, 300) : ''));
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        if (!jsonMode) console.warn('  ' + (label || '请求') + ' 第 ' + attempt + ' 次失败，重试中：' + error.message);
        await sleep(1500 * attempt);
      }
    }
  }
  throw lastError;
}

async function readJson(response, label) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error((label || '响应') + ' 不是合法 JSON：' + text.slice(0, 200));
  }
}

async function pollDeploy(siteId, deployId, headers) {
  const started = Date.now();
  while (Date.now() - started < 180000) {
    const response = await fetch(API_BASE + '/sites/' + encodeURIComponent(siteId) + '/deploys/' + encodeURIComponent(deployId), {
      headers,
      signal: AbortSignal.timeout(60000)
    });
    if (response.ok) {
      const deploy = await readJson(response, '查询部署状态');
      if (deploy.state === 'ready') return deploy;
      if (deploy.state === 'error') throw new Error(deploy.error_message || 'Netlify 部署失败');
      if (!jsonMode) console.log('  部署状态：' + (deploy.state || '等待中'));
    }
    await sleep(2000);
  }
  throw new Error('等待 Netlify 部署完成超时');
}

async function main() {
  if (!fs.existsSync(deployDir) || !fs.statSync(deployDir).isDirectory()) {
    fail('部署目录不存在：' + deployDir);
  }
  if (!fs.existsSync(path.join(deployDir, 'index.html'))) {
    fail('部署目录里缺少 index.html：' + deployDir);
  }

  const allFiles = collectFiles(deployDir);
  if (!allFiles.length) fail('部署目录里没有可发布的文件');

  const entries = allFiles.map((file) => {
    const relative = path.relative(deployDir, file).split(path.sep).join('/');
    const buffer = fs.readFileSync(file);
    return { file, relative, buffer, hash: sha1(buffer) };
  });

  const filesMap = {};
  entries.forEach((entry) => {
    filesMap[entry.relative] = entry.hash;
  });

  if (!jsonMode) console.log('准备匿名部署 ' + entries.length + ' 个文件到 Netlify Drop…');

  const baseHeaders = {
    'User-Agent': USER_AGENT,
    Referer: 'https://app.netlify.com'
  };

  const tokenResponse = await request(API_BASE + '/drop/token', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, baseHeaders)
  }, '获取 Drop 令牌');
  const tokenJson = await readJson(tokenResponse, '获取 Drop 令牌');
  const dropToken = tokenJson.token;
  if (!dropToken) throw new Error('Netlify Drop 未返回 token');

  const createResponse = await request(API_BASE + '/drop', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, baseHeaders),
    body: JSON.stringify({
      files: filesMap,
      token: dropToken,
      created_via: 'ai-study-skill-hub'
    })
  }, '创建 Drop 部署');
  const created = await readJson(createResponse, '创建 Drop 部署');

  const siteId = created.id;
  const deployId = created.deploy_id;
  const subdomain = created.subdomain;
  if (!siteId || !deployId) throw new Error('Netlify Drop 返回缺少 site/deploy id');

  const required = Array.isArray(created.required) ? new Set(created.required) : null;
  const uploadEntries = required ? entries.filter((entry) => required.has(entry.hash)) : entries;

  if (!jsonMode) {
    console.log('需要上传 ' + uploadEntries.length + ' / ' + entries.length + ' 个文件…');
  }

  for (const entry of uploadEntries) {
    const encodedPath = entry.relative.split('/').map(encodeURIComponent).join('/');
    await request(API_BASE + '/deploys/' + encodeURIComponent(deployId) + '/files/' + encodedPath, {
      method: 'PUT',
      headers: Object.assign({
        'Content-Type': 'application/octet-stream',
        Authorization: 'Bearer ' + dropToken
      }, baseHeaders),
      body: entry.buffer
    }, '上传 ' + entry.relative, 5);
    if (!jsonMode) console.log('  已上传 ' + entry.relative);
  }

  if (!jsonMode) console.log('等待 Netlify 生成站点…');
  const deploy = await pollDeploy(siteId, deployId, baseHeaders);
  const siteUrl = (deploy.ssl_url || deploy.url || (subdomain ? 'https://' + subdomain + '.netlify.app' : '')).replace(/\/+$/, '');
  if (!siteUrl) throw new Error('Netlify 没有返回站点地址');
  const claimUrl = 'https://app.netlify.com/drop/' + subdomain + '#drop_token=' + dropToken;
  const catalogUrl = siteUrl + '/catalog.json';

  let claimed = false;
  const authToken = process.env.NETLIFY_AUTH_TOKEN;
  if (authToken) {
    await request(API_BASE + '/drop/claim', {
      method: 'POST',
      headers: Object.assign({
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + authToken
      }, baseHeaders),
      body: JSON.stringify({ site: siteId, token: dropToken })
    }, '认领站点');
    claimed = true;
  }

  const result = {
    ok: true,
    site_id: siteId,
    deploy_id: deployId,
    site_url: siteUrl,
    catalog_url: catalogUrl,
    claim_url: claimUrl,
    claim_expires_minutes: CLAIM_LIMIT_MINUTES,
    claimed
  };

  if (jsonMode) {
    console.log(JSON.stringify(result));
    return;
  }

  console.log('');
  console.log('部署成功' + (claimed ? '（已认领）' : ''));
  console.log('Site URL   : ' + siteUrl);
  console.log('Catalog URL: ' + catalogUrl);
  if (!claimed) {
    console.log('');
    console.log('认领地址（' + CLAIM_LIMIT_MINUTES + ' 分钟内有效）：');
    console.log('  ' + claimUrl);
    console.log('打开认领地址并登录/注册 Netlify，站点才会长期保留；超时未认领会自动删除。');
    console.log('认领地址里包含认领令牌，不要发到群聊或公开仓库。');
    console.log('认领后注意：Netlify 新账号默认把项目设为 Private；请到 Project configuration → General →');
    console.log('Visitor access → Project visibility 选择 Public，否则访客会看到登录页/HTTP 401。');
  }
}

main().catch((error) => {
  fail(error && error.message ? error.message : String(error));
});
