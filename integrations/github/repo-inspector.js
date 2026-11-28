import fs from 'node:fs';
import path from 'node:path';
import { findSecrets } from '../../shared/secrets.js';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build']);
const MAX_FILES = 5000;
const MAX_SCAN_BYTES = 200_000;
const MAX_FINDINGS = 100;
const LIFECYCLE = ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish'];

const LICENSE_RULES = [
  ['AGPL-3.0', /GNU AFFERO GENERAL PUBLIC LICENSE/i, 'copyleft'],
  ['LGPL', /GNU LESSER GENERAL PUBLIC LICENSE/i, 'copyleft'],
  ['GPL-3.0', /GNU GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 3/i, 'copyleft'],
  ['GPL-2.0', /GNU GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 2/i, 'copyleft'],
  ['MPL-2.0', /Mozilla Public License[\s\S]{0,100}2\.0/i, 'weak-copyleft'],
  ['Apache-2.0', /Apache License[\s\S]{0,100}Version 2\.0/i, 'permissive'],
  ['MIT', /Permission is hereby granted, free of charge/i, 'permissive'],
  ['BSD-3-Clause', /Redistribution and use in source and binary forms[\s\S]*Neither the name/i, 'permissive'],
  ['BSD-2-Clause', /Redistribution and use in source and binary forms/i, 'permissive'],
  ['ISC', /Permission to use, copy, modify, and\/or distribute this software/i, 'permissive'],
  ['Unlicense', /This is free and unencumbered software/i, 'public-domain']
];

const RISK_RULES = [
  { ext: ['.sh', '.bash', '.md', '.yml', '.yaml', '.js', '.py'], re: /(curl|wget)[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/i, severity: 'high', rule: 'pipe-to-shell', detail: 'Downloads and executes remote code' },
  { ext: ['.sh', '.bash'], re: /\brm\s+-rf\s+(\/|~|\$HOME)(\s|$)/, severity: 'high', rule: 'destructive-rm', detail: 'Recursive delete of a root/home path' },
  { ext: ['.js', '.mjs', '.cjs', '.ts'], re: /\b(child_process|execSync|spawnSync)\b|\beval\s*\(|new Function\s*\(/, severity: 'medium', rule: 'js-dynamic-exec', detail: 'Spawns processes or evaluates dynamic code' },
  { ext: ['.py'], re: /\bos\.system\s*\(|\bsubprocess\.|\beval\s*\(|\bexec\s*\(|pickle\.loads?\s*\(|__import__\s*\(/, severity: 'medium', rule: 'py-dynamic-exec', detail: 'Spawns processes, evaluates code or unpickles data' },
  { ext: ['.js', '.mjs', '.cjs', '.ts', '.py', '.sh'], re: /\bhttps?:\/\/(?!localhost|127\.0\.0\.1)[^\s'"`]+/i, severity: 'info', rule: 'network-reference', detail: 'References external URLs (check what is sent where)' }
];

function detectLicense(repoDir, entries) {
  const file = entries.find((e) => /^(LICEN[SC]E|COPYING|UNLICENSE)(\.|$)/i.test(e));
  if (!file) return { file: null, spdx: null, category: 'none' };
  const text = fs.readFileSync(path.join(repoDir, file), 'utf8').slice(0, 20000);
  for (const [spdx, re, category] of LICENSE_RULES) if (re.test(text)) return { file, spdx, category };
  return { file, spdx: null, category: 'unknown' };
}

/**
 * Static, read-only analysis of a local repository directory. Never executes repository code,
 * never follows symlinks. The license result is a heuristic, not legal advice.
 */
export function analyzeRepo(repoDir, { maxFiles = MAX_FILES } = {}) {
  const root = fs.realpathSync(repoDir);
  const ext = new Map();
  const manifests = [];
  const risks = [];
  let fileCount = 0;
  let totalBytes = 0;
  let truncated = false;
  const topEntries = fs.readdirSync(root);
  const dependencies = { npm: null, python: null };

  const addRisk = (severity, file, rule, detail) => {
    if (risks.length < MAX_FINDINGS) risks.push({ severity, file, rule, detail });
  };

  const stack = [root];
  while (stack.length && !truncated) {
    const dir = stack.pop();
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isSymbolicLink()) continue;
      const abs = path.join(dir, d.name);
      const rel = path.relative(root, abs);
      if (d.isDirectory()) { if (!SKIP_DIRS.has(d.name)) stack.push(abs); continue; }
      if (!d.isFile()) continue;
      if (++fileCount > maxFiles) { truncated = true; break; }
      const st = fs.statSync(abs);
      totalBytes += st.size;
      const e = path.extname(d.name).toLowerCase() || d.name;
      ext.set(e, (ext.get(e) ?? 0) + 1);

      if (['package.json', 'requirements.txt', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Gemfile', 'pom.xml'].includes(d.name)) manifests.push(rel);
      if (st.size > MAX_SCAN_BYTES) continue;
      const lower = path.extname(d.name).toLowerCase();
      const scannable = ['.js', '.mjs', '.cjs', '.ts', '.py', '.sh', '.bash', '.md', '.yml', '.yaml', '.json', '.toml', '.txt', '.env'].includes(lower) || d.name === '.env';
      if (!scannable) continue;
      let text;
      try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
      if (text.includes('\0')) continue;

      if (d.name === '.env') addRisk('high', rel, 'committed-env-file', 'A .env file is committed');
      const secretKinds = findSecrets(text);
      if (secretKinds.length) addRisk('high', rel, 'possible-secret', `Possible credentials: ${secretKinds.join(', ')}`);
      for (const rule of RISK_RULES) {
        if (rule.ext.includes(lower) && rule.re.test(text)) {
          if (rule.severity === 'info' && risks.filter((r) => r.rule === 'network-reference').length >= 5) continue;
          addRisk(rule.severity, rel, rule.rule, rule.detail);
        }
      }

      if (d.name === 'package.json' && rel === 'package.json') {
        try {
          const pkg = JSON.parse(text);
          const scripts = Object.keys(pkg.scripts ?? {}).filter((s) => LIFECYCLE.includes(s));
          dependencies.npm = { name: pkg.name ?? null, license: pkg.license ?? null, dependencies: Object.keys(pkg.dependencies ?? {}), devDependencies: Object.keys(pkg.devDependencies ?? {}), lifecycleScripts: scripts };
          for (const s of scripts) addRisk('high', rel, 'npm-lifecycle-script', `"${s}" script runs automatically on install: ${String(pkg.scripts[s]).slice(0, 120)}`);
        } catch { addRisk('low', rel, 'invalid-json', 'package.json is not valid JSON'); }
      }
      if (d.name === 'requirements.txt' && rel === 'requirements.txt') {
        dependencies.python = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 200);
      }
    }
  }

  const license = detectLicense(root, topEntries);
  const readme = topEntries.find((e) => /^README(\.|$)/i.test(e)) ?? null;
  const high = risks.filter((r) => r.severity === 'high').length;
  const notes = [];
  if (license.category === 'none') notes.push('No license file: code is all-rights-reserved by default. Do not integrate it without permission.');
  if (license.category === 'copyleft') notes.push('Copyleft license: integrating may impose obligations on this project. Review before use.');
  if (license.category === 'unknown') notes.push('License text was not recognised. Read it manually.');
  if (high > 0) notes.push(`${high} high-severity finding(s): review manually before running anything from this repository.`);
  if (truncated) notes.push(`Scan stopped after ${maxFiles} files.`);

  return {
    name: path.basename(root),
    fileCount: Math.min(fileCount, maxFiles),
    totalBytes,
    truncated,
    languages: [...ext.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([extension, count]) => ({ extension, count })),
    license,
    readme,
    manifests: manifests.slice(0, 50),
    dependencies,
    risks,
    notes,
    safeToRunAutomatically: false
  };
}
