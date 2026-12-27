#!/usr/bin/env node
/* 双端一致性：平台规则（site/shared/skill-rules.mjs） vs App 运行时快照（spec/app-runtime/skills_runtime.js）
 * 外加 App SHA-256 与 Node crypto 对照。用法：node scripts/check-conformance.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { validateSkill } from '../site/shared/skill-rules.mjs';

const root = process.cwd();
const runtimeFile = path.join(root, 'spec/app-runtime/skills_runtime.js');
const fixturesDir = path.join(root, 'spec/fixtures');
const errors = [];
let checked = 0;

function canon(o) {
  if (Array.isArray(o)) return o.map(canon);
  if (o && typeof o === 'object') {
    const r = {};
    Object.keys(o).sort().forEach((k) => { r[k] = canon(o[k]); });
    return r;
  }
  return o;
}
function same(a, b) { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }

// 载入 App 运行时快照（最小 DOM 桩，只为调用 validateSkill / sha256）
const code = fs.readFileSync(runtimeFile, 'utf8');
const ctx = {
  window: { __learnAppVersion: '30.0.0' },
  document: { addEventListener() { }, getElementById() { return null; }, querySelectorAll() { return []; }, createElement() { return { style: {} }; } },
  localStorage: { getItem() { return null; }, setItem() { } },
  navigator: {}, console, setTimeout, clearTimeout,
  TextEncoder, TextDecoder, Uint8Array, Uint32Array
};
ctx.window.window = ctx.window;
vm.createContext(ctx);
try { vm.runInContext(code, ctx); } catch (e) { console.error('✗ 载入 App 运行时失败：' + e.message); process.exit(1); }
const appVal = ctx.window.__skillValidateForTest;
const appSha = ctx.window.__skillSha256ForTest;
if (typeof appVal !== 'function' || typeof appSha !== 'function') { console.error('✗ App 运行时没有测试出口（__skillValidateForTest / __skillSha256ForTest）'); process.exit(1); }

for (const kind of ['valid', 'invalid']) {
  const dir = path.join(fixturesDir, kind);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    checked++;
    const p = validateSkill(data.skill);
    const a = appVal(data.skill);
    if (data.expect === 'valid') {
      if (!p.ok) errors.push('平台误拒 valid/' + f + '：' + (p.error || ''));
      if (!a.ok) errors.push('App 误拒 valid/' + f + '：' + (a.error || ''));
      if (p.ok && a.ok && !same(p.skill, a.skill)) {
        errors.push('双端规范化不一致 valid/' + f + '\n    平台: ' + JSON.stringify(p.skill) + '\n    App : ' + JSON.stringify(a.skill));
      }
    } else {
      if (p.ok) errors.push('平台误收 invalid/' + f);
      if (a.ok) errors.push('App 误收 invalid/' + f);
    }
  }
}

// SHA-256 对照
for (const s of ['', 'abc', '中文测试', 'a'.repeat(200), '{"id":"x","name":"测试"}']) {
  const exp = crypto.createHash('sha256').update(s, 'utf8').digest('hex');
  const got = appSha(s);
  if (got !== exp) errors.push('SHA-256 不一致：' + JSON.stringify(s.slice(0, 20)) + ' app=' + got.slice(0, 12) + ' node=' + exp.slice(0, 12));
}

if (errors.length) {
  console.error('✗ 双端一致性检查失败：\n' + errors.map((e) => '  • ' + e).join('\n'));
  process.exit(1);
}
console.log('✓ 双端一致性通过：' + checked + ' 个 fixtures（平台规则 vs App v30.0 运行时），SHA-256 5 组向量一致');
