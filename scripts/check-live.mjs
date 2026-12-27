#!/usr/bin/env node
/* 检查线上站点：CORS / 技能数 / sha256 / 创作器
 * 用法：node scripts/check-live.mjs [--url https://.../]
 * 默认检查当前站点；部署后手动运行。Node 18+，无需依赖。
 */
import crypto from 'node:crypto';
import https from 'node:https';

const args = process.argv.slice(2);
let base = 'https://delightful-marzipan-86e849.netlify.app/';
const ui = args.indexOf('--url');
if (ui >= 0) base = args[ui + 1];
if (!base.endsWith('/')) base += '/';
const origin = 'https://appassets.androidplatform.net';

function get(path, withOrigin) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + path + (path.includes('?') ? '&' : '?') + 'v=' + Date.now());
    if (u.protocol !== 'https:') return reject(new Error('只支持 https'));
    const headers = { 'User-Agent': 'ai-study-skill-hub-live-check' };
    if (withOrigin) headers.Origin = origin;
    const req = https.get(u, { headers, timeout: 25000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

const errors = [];
const notes = [];
try {
  const home = await get('', true);
  if (home.status !== 200) errors.push('首页 HTTP ' + home.status);
  if (!home.buf.toString('utf8').includes('写技能')) errors.push('首页没有「写技能」入口');
  const catRes = await get('catalog.json', true);
  if (catRes.headers['access-control-allow-origin'] !== '*') errors.push('catalog.json 缺少 CORS（当前：' + catRes.headers['access-control-allow-origin'] + '）');
  const cat = JSON.parse(catRes.buf.toString('utf8'));
  if (cat.schema !== 'learn-skill-catalog/v1') errors.push('catalog schema 不对');
  notes.push('线上技能：' + cat.skills.length + ' 个');
  for (const e of cat.skills) {
    const p = await get(e.package, true);
    if (p.status !== 200) { errors.push(e.id + ' 技能包 HTTP ' + p.status); continue; }
    const hash = crypto.createHash('sha256').update(p.buf).digest('hex');
    if (hash !== e.sha256) errors.push(e.id + ' sha256 不一致');
    if (p.headers['access-control-allow-origin'] !== '*') errors.push(e.id + ' 技能包缺少 CORS');
  }
  const cr = await get('creator/', true);
  if (cr.status !== 200 || !cr.buf.toString('utf8').includes('最低 App 版本')) errors.push('创作器页面异常');
  const crjs = await get('creator/creator.js', true);
  if (crjs.status !== 200) errors.push('creator.js 无法访问');
  notes.push('首页 / catalog / 技能包 / 创作器 均可访问');
} catch (e) {
  errors.push('请求失败：' + ((e && e.message) || e));
}
if (notes.length) notes.forEach((n) => console.log('· ' + n));
if (errors.length) {
  console.error('✗ 线上检查失败：\n' + errors.map((e) => '  • ' + e).join('\n'));
  process.exit(1);
}
console.log('✓ 线上检查通过：CORS、技能哈希、创作器正常');
