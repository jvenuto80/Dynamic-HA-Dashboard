#!/usr/bin/env node
/**
 * Scan git-tracked text for private addresses and an optional external denylist.
 *
 * Generic rules (always on): RFC1918 IPv4, private DNS suffixes (.lan, .internal,
 * localdomain, and the home arpa zone), and IPv6 unique-local literals.
 * Documented examples live in .privacy-allowlist.
 *
 * Denylist: GLANCE_PRIVACY_DENYLIST (path) or GLANCE_PRIVACY_DENYLIST_CONTENT.
 * When neither is set, or the file is missing, the denylist check is skipped.
 * A matched denylist term is never printed — only its line number in the file.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDenylistMatcher,
  genericFindings,
  parseAllowlist,
  parseDenylist,
  pathExempt,
} from './privacy-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_EXT = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|mp4|mp3|pdf|gz|zip|wasm|bin)$/i;

function trackedFiles() {
  const staged = process.argv.includes('--staged');
  const args = staged ? ['diff', '--cached', '--name-only', '-z'] : ['ls-files', '-z'];
  const out = execFileSync('git', args, { cwd: root, encoding: 'buffer' });
  return out.toString('utf8').split('\0').filter(Boolean);
}

function skipPath(rel, allow) {
  const norm = rel.replace(/\\/g, '/');
  if (norm === 'package-lock.json' || norm.endsWith('/package-lock.json')) return true;
  if (norm.split('/').some((part) => part === 'node_modules' || part === 'dist')) return true;
  if (SKIP_EXT.test(norm)) return true;
  if (pathExempt(norm, allow.globs)) return true;
  return false;
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i += 1) if (buf[i] === 0) return true;
  return false;
}

function loadDenylist() {
  const content = process.env.GLANCE_PRIVACY_DENYLIST_CONTENT;
  if (content && content.trim()) return content;
  const file = process.env.GLANCE_PRIVACY_DENYLIST;
  if (file && existsSync(file)) return readFileSync(file, 'utf8');
  console.log('privacy denylist check skipped (set GLANCE_PRIVACY_DENYLIST or GLANCE_PRIVACY_DENYLIST_CONTENT)');
  return null;
}

const allowPath = path.join(root, '.privacy-allowlist');
const allow = parseAllowlist(existsSync(allowPath) ? readFileSync(allowPath, 'utf8') : '');
const denylistText = loadDenylist();
const matchDeny = buildDenylistMatcher(denylistText == null ? [] : parseDenylist(denylistText));

const findings = [];
for (const rel of trackedFiles()) {
  if (skipPath(rel, allow)) continue;
  const abs = path.join(root, rel);
  if (!existsSync(abs)) continue;
  let buf;
  try {
    buf = readFileSync(abs);
  } catch {
    continue;
  }
  if (isBinary(buf)) continue;
  const text = buf.toString('utf8');
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/\r$/, '');
    const lineNo = index + 1;
    for (const detail of genericFindings(line, allow)) {
      findings.push(`${rel}:${lineNo}: ${detail}`);
    }
    for (const entry of matchDeny(line)) {
      findings.push(`${rel}:${lineNo}: matches private denylist entry #${entry}`);
    }
  });
}

if (findings.length) {
  for (const finding of findings) console.error(finding);
  console.error(`privacy check failed: ${findings.length} finding(s)`);
  process.exitCode = 1;
} else {
  console.log('privacy check passed');
}
