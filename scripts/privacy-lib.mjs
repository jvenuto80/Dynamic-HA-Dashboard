/**
 * Pure matching helpers for the privacy check. No filesystem or git access.
 * Generic-rule hits may include the matched address. Denylist hits are line
 * numbers in the denylist only — never the term itself.
 */

const IPV4_RE = /(?<![A-Za-z0-9_])(\d{1,3}(?:\.\d{1,3}){3})(?![A-Za-z0-9_.])/g;
const HOST_RE = /(?<![A-Za-z0-9-])((?:[A-Za-z0-9-]+\.)*home\.arpa|(?:[A-Za-z0-9-]+\.)+(?:lan|internal|localdomain))(?![A-Za-z0-9-]|\.[A-Za-z0-9-])/gi;
const IPV6_RE = /(?<![A-Za-z0-9_])\[?([0-9a-f:]{2,})\]?(?![A-Za-z0-9_])/gi;

export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0);
}

export function isPrivateIPv4(ip) {
  const n = ipv4ToInt(ip);
  if (n == null) return false;
  const a = n >>> 24;
  const b = (n >>> 16) & 255;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function inCidr(ip, cidr) {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base);
  if (ipInt == null || baseInt == null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/** Expanded lowercase hextets, or null when `literal` is not a pure IPv6 address. */
export function normalizeIpv6(literal) {
  const s = String(literal).trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!s.includes(':') || s.includes('.')) return null;
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const expand = (part) => (part ? part.split(':') : []);
  let groups;
  if (halves.length === 2) {
    const left = expand(halves[0]);
    const right = expand(halves[1]);
    if (left.length + right.length > 7) return null;
    groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  } else {
    groups = expand(s);
  }
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.padStart(4, '0')).join(':');
}

/** True for IPv6 unique-local addresses whose first hextet is in the fd00–fdff range. */
export function isUla(literal) {
  const norm = normalizeIpv6(literal);
  if (!norm) return false;
  return (parseInt(norm.slice(0, 4), 16) & 0xff00) === 0xfd00;
}

export function parseAllowlist(text) {
  const exactIps = new Set();
  const cidrs = [];
  const ipv6 = new Set();
  const exact = new Set();
  const globs = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\r$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('path:')) {
      const glob = line.slice('path:'.length).trim();
      if (glob) globs.push(glob);
      continue;
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/.test(line)) {
      cidrs.push(line);
      continue;
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(line) && ipv4ToInt(line) != null) {
      exactIps.add(line);
      continue;
    }
    const v6 = normalizeIpv6(line);
    if (v6) {
      ipv6.add(v6);
      continue;
    }
    exact.add(line.toLowerCase());
  }
  return { exactIps, cidrs, ipv6, exact, globs };
}

export function parseDenylist(text) {
  const entries = [];
  String(text).split('\n').forEach((raw, index) => {
    const line = raw.replace(/\r$/, '').trim();
    if (!line || line.startsWith('#')) return;
    entries.push({ line: index + 1, term: line });
  });
  return entries;
}

export function ipAllowed(ip, allow) {
  if (allow.exactIps.has(ip)) return true;
  return allow.cidrs.some((cidr) => inCidr(ip, cidr));
}

export function ipv6Allowed(literal, allow) {
  const norm = normalizeIpv6(literal);
  return norm != null && allow.ipv6.has(norm);
}

function globToRegExp(glob) {
  const body = glob
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${body}$`);
}

export function pathExempt(file, globs) {
  const norm = file.replace(/\\/g, '/');
  return globs.some((glob) => globToRegExp(glob).test(norm));
}

/** Generic-rule hits for one line. Each string includes the matched address. */
export function genericFindings(line, allow) {
  const hits = [];
  const seen = new Set();
  const add = (detail) => {
    if (!seen.has(detail)) {
      seen.add(detail);
      hits.push(detail);
    }
  };

  IPV4_RE.lastIndex = 0;
  for (const match of line.matchAll(IPV4_RE)) {
    const ip = match[1];
    if (isPrivateIPv4(ip) && !ipAllowed(ip, allow)) add(`private IPv4 ${ip}`);
  }

  HOST_RE.lastIndex = 0;
  for (const match of line.matchAll(HOST_RE)) {
    const host = match[1];
    if (!allow.exact.has(host.toLowerCase())) add(`private hostname ${host}`);
  }

  IPV6_RE.lastIndex = 0;
  for (const match of line.matchAll(IPV6_RE)) {
    const literal = match[1];
    if (isUla(literal) && !ipv6Allowed(literal, allow)) add(`private IPv6 ${literal}`);
  }
  return hits;
}

/**
 * Matcher returning denylist line numbers only. Terms are matched
 * case-insensitively and must not be bordered by [A-Za-z0-9_].
 */
export function buildDenylistMatcher(entries) {
  const usable = entries.filter((entry) => entry.term);
  if (!usable.length) return () => [];
  const lineOf = new Map();
  for (const entry of usable) {
    const key = entry.term.toLowerCase();
    if (!lineOf.has(key)) lineOf.set(key, entry.line);
  }
  const parts = [...usable]
    .sort((a, b) => b.term.length - a.term.length)
    .map((entry) => escapeRegExp(entry.term));
  const regexes = [];
  const chunk = 400;
  for (let i = 0; i < parts.length; i += chunk) {
    regexes.push(new RegExp(`(?<![A-Za-z0-9_])(?:${parts.slice(i, i + chunk).join('|')})(?![A-Za-z0-9_])`, 'gi'));
  }
  return (line) => {
    const hits = new Set();
    for (const re of regexes) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(line)) !== null) {
        const lineNo = lineOf.get(match[0].toLowerCase());
        if (lineNo) hits.add(lineNo);
        if (match.index === re.lastIndex) re.lastIndex += 1;
      }
    }
    return [...hits];
  };
}
