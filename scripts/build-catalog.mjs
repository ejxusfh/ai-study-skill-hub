#!/usr/bin/env node
/* 从 site/skills/ + site/meta/ 生成 site/catalog.json（单一事实源）
 * 用法：
 *   node scripts/build-catalog.mjs --write   # 写入（默认）
 *   node scripts/build-catalog.mjs --check   # 只检查是否与仓库一致（CI 用）
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { validatePackageObject, validateCatalogEntry, CATALOG_SCHEMA, PACKAGE_FORMAT } from '../site/shared/skill-rules.mjs';

const args = process.argv.slice(2);
const check = args.includes('--check');
const ri = args.indexOf('--root');
const root = path.resolve(ri >= 0 ? args[ri + 1] : 'site');
const errors = [];

function readJson(file, label) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { errors.push(label + '：读不到或不是 JSON（' + e.message + '）'); return null; }
}

const metaDir = path.join(root, 'meta');
const skillsDir = path.join(root, 'skills');
const catMeta = readJson(path.join(metaDir, 'catalog.json'), 'meta/catalog.json') || {};
const updatedAt = catMeta.updatedAt || new Date().toISOString().slice(0, 10);

const entries = [];
const seen = new Set();
for (const f of fs.readdirSync(skillsDir).filter((x) => x.endsWith('.learnskill.json')).sort()) {
  const file = path.join(skillsDir, f);
  const buf = fs.readFileSync(file);
  const pkg = readJson(file, 'skills/' + f);
  if (!pkg) continue;
  if (pkg.format !== PACKAGE_FORMAT) { errors.push('skills/' + f + '：format 必须是 ' + PACKAGE_FORMAT); continue; }
  const r = validatePackageObject(pkg);
  if (!r.ok) { r.errors.forEach((e) => errors.push('skills/' + f + '：' + e)); continue; }
  const sk = r.skill;
  if (f !== sk.id + '.learnskill.json') { errors.push('skills/' + f + '：文件名必须是 ' + sk.id + '.learnskill.json'); continue; }
  if (seen.has(sk.id)) { errors.push('重复 id：' + sk.id); continue; }
  seen.add(sk.id);
  const meta = readJson(path.join(metaDir, sk.id + '.json'), 'meta/' + sk.id + '.json') || {};
  const canWrite = !!(sk.write && sk.write.target === 'weekTasks');
  const entry = {
    id: sk.id,
    name: sk.name,
    icon: sk.icon || '🧩',
    version: sk.version || '1.0.0',
    author: sk.author || '未署名',
    description: sk.description || '',
    readonly: !canWrite,
    sockets: sk.sockets,
    package: 'skills/' + sk.id + '.learnskill.json',
    tags: Array.isArray(meta.tags) ? meta.tags.slice(0, 10) : [],
    sha256: crypto.createHash('sha256').update(buf).digest('hex')
  };
  if (sk.minAppVersion) entry.minAppVersion = sk.minAppVersion;
  const er = validateCatalogEntry(entry);
  if (!er.ok) { er.errors.forEach((e) => errors.push(sk.id + '：' + e)); continue; }
  entries.push({ order: Number.isFinite(meta.order) ? meta.order : 999, entry });
}

entries.sort((a, b) => (a.order - b.order) || a.entry.id.localeCompare(b.entry.id));
const catalog = { schema: CATALOG_SCHEMA, updatedAt, skills: entries.map((x) => x.entry) };
const text = JSON.stringify(catalog, null, 2) + '\n';
const catFile = path.join(root, 'catalog.json');

if (errors.length) {
  console.error('✗ 构建失败：\n' + errors.map((e) => '  • ' + e).join('\n'));
  process.exit(1);
}
if (check) {
  let cur = '';
  try { cur = fs.readFileSync(catFile, 'utf8'); } catch (e) { }
  if (cur !== text) {
    console.error('✗ catalog.json 与构建结果不一致。请运行：node scripts/build-catalog.mjs --write');
    process.exit(1);
  }
  console.log('✓ build-catalog --check 通过：' + catalog.skills.length + ' 个技能，catalog 与 skills/ + meta/ 一致');
} else {
  fs.writeFileSync(catFile, text, 'utf8');
  console.log('✓ 已生成 catalog.json：' + catalog.skills.length + ' 个技能（含 sha256）');
}
