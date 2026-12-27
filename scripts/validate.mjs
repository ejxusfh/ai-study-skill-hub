#!/usr/bin/env node
/* AI 学习手账 · 技能目录校验
 * 用法：
 *   node scripts/validate.mjs --root site
 *   node scripts/validate.mjs path/to/file.learnskill.json [...]
 * 退出码：0 通过；1 有错误。无第三方依赖（Node 18+）。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  CATALOG_SCHEMA, PACKAGE_FORMAT, validateSkill, validatePackageObject, validateCatalogEntry
} from '../site/shared/skill-rules.mjs';

const args = process.argv.slice(2);
let root = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--root') { root = args[++i]; }
  else if (args[i] === '--help' || args[i] === '-h') {
    console.log('用法: node scripts/validate.mjs [--root site] [技能包文件...]');
    process.exit(0);
  } else files.push(args[i]);
}

const errors = [];
const warnings = [];
const notes = [];
function err(msg) { errors.push(msg); }
function warn(msg) { warnings.push(msg); }

function readJson(file, label) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch (e) { err(label + ' 读不到：' + file); return null; }
  try { return JSON.parse(raw); }
  catch (e) { err(label + ' 不是合法 JSON：' + e.message); return null; }
}

function sameSet(a, b) {
  const sa = new Set((a || []).map(String));
  const sb = new Set((b || []).map(String));
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

function validateOneSkillFile(file, label) {
  const obj = readJson(file, label);
  if (!obj) return;
  const r = validatePackageObject(obj);
  if (!r.ok) { r.errors.forEach(function (x) { err(label + '：' + x); }); return; }
  notes.push(label + ' → ' + r.skill.id + ' v' + r.skill.version + '（' + (r.skill.write ? '可写本周任务' : '只读') + '）');
}

function validateCatalog(rootDir) {
  const site = path.resolve(rootDir);
  const catFile = path.join(site, 'catalog.json');
  const cat = readJson(catFile, 'catalog.json');
  if (!cat) return;
  if (cat.schema !== CATALOG_SCHEMA) err('catalog.schema 必须是 ' + CATALOG_SCHEMA);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(cat.updatedAt || ''))) err('catalog.updatedAt 必须是 YYYY-MM-DD');
  if (!Array.isArray(cat.skills) || !cat.skills.length) { err('catalog.skills 必须是非空数组'); return; }

  const seen = new Set();
  const referenced = new Set();
  cat.skills.forEach(function (entry, i) {
    const label = 'catalog.skills[' + i + ']' + (entry && entry.id ? '（' + entry.id + '）' : '');
    const er = validateCatalogEntry(entry);
    if (!er.ok) { er.errors.forEach(function (x) { err(label + '：' + x); }); return; }
    if (seen.has(entry.id)) err(label + '：id 重复');
    seen.add(entry.id);

    const pkgRel = entry.package;
    const pkgFile = path.resolve(site, pkgRel);
    if (!pkgFile.startsWith(site + path.sep)) { err(label + '：package 路径越界'); return; }
    if (!fs.existsSync(pkgFile)) { err(label + '：找不到技能包 ' + pkgRel); return; }
    referenced.add(pkgFile);

    let pkgBuf;
    try { pkgBuf = fs.readFileSync(pkgFile); } catch (e) { err(label + '：读不到技能包 ' + pkgRel); return; }
    let obj;
    try { obj = JSON.parse(pkgBuf.toString('utf8')); } catch (e) { err(pkgRel + '：不是合法 JSON：' + e.message); return; }
    if (obj.format !== PACKAGE_FORMAT) warn(label + '：技能包没有 format=' + PACKAGE_FORMAT + '（旧格式仍可安装）');
    const r = validatePackageObject(obj);
    if (!r.ok) { r.errors.forEach(function (x) { err(pkgRel + '：' + x); }); return; }
    const sk = r.skill;

    const actualHash = crypto.createHash('sha256').update(pkgBuf).digest('hex');
    if (entry.sha256 !== actualHash) err(label + '：sha256 与技能包文件不一致（应为 ' + actualHash + '），请重新运行 build-catalog');
    if (entry.minAppVersion != null && sk.minAppVersion !== entry.minAppVersion) err(label + '：catalog minAppVersion 与技能包不一致');
    if (sk.minAppVersion && entry.minAppVersion !== sk.minAppVersion) err(label + '：技能包有 minAppVersion，但 catalog 缺少/不一致');

    if (sk.id !== entry.id) err(label + '：catalog id=' + entry.id + ' 与包内 id=' + sk.id + ' 不一致');
    if (String(sk.version || '1.0.0') !== String(entry.version || '1.0.0')) err(label + '：catalog version=' + entry.version + ' 与包内 version=' + sk.version + ' 不一致');
    if (sk.name !== entry.name) warn(label + '：catalog name 与包内 name 不一致');
    if ((sk.author || '未署名') !== (entry.author || '未署名')) warn(label + '：catalog author 与包内 author 不一致');
    const canWrite = !!(sk.write && sk.write.target === 'weekTasks');
    if (entry.readonly === canWrite) err(label + '：readonly 与技能写入权限不一致（有 write.weekTasks 应为 readonly:false）');
    if (!sameSet(entry.sockets, sk.sockets)) err(label + '：catalog sockets 与包内 sockets 不一致');
    notes.push(label + ' → v' + sk.version + '（' + (canWrite ? '可写本周任务' : '只读') + '）');
  });

  // orphan package warning
  const skDir = path.join(site, 'skills');
  if (fs.existsSync(skDir)) {
    fs.readdirSync(skDir).filter(function (f) { return f.endsWith('.learnskill.json'); }).forEach(function (f) {
      const p = path.resolve(skDir, f);
      if (!referenced.has(p)) warn('skills/' + f + ' 没有被 catalog.json 引用');
    });
  }
  notes.unshift('目录：' + cat.skills.length + ' 个技能；更新于 ' + (cat.updatedAt || '—') + '；sha256 已核对');
}

if (!files.length) {
  if (!root) {
    root = fs.existsSync('site/catalog.json') ? 'site' : '.';
  }
  validateCatalog(root);
} else {
  files.forEach(function (f, i) { validateOneSkillFile(path.resolve(f), path.basename(f) + '（第 ' + (i + 1) + ' 个）'); });
}

function printList(title, list, mark) {
  if (!list.length) return;
  console.log('\n' + title);
  list.forEach(function (x) { console.log('  ' + mark + ' ' + x); });
}

if (notes.length) { console.log('✓ 检查通过的部分'); notes.forEach(function (x) { console.log('  · ' + x); }); }
if (warnings.length) printList('⚠ 提醒（不阻止通过）', warnings, '·');
if (errors.length) printList('✗ 错误（需要修）', errors, '✗');

if (errors.length) {
  console.log('\n结果：失败（' + errors.length + ' 个错误）');
  process.exit(1);
}
console.log('\n结果：通过');
