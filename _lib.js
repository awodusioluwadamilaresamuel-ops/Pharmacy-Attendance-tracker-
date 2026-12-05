import crypto from 'node:crypto';

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

export function configured() {
  return !!(URL_ && TOK && process.env.DATA_KEY && process.env.SESSION_SECRET && process.env.ADMIN_PASSWORD);
}

export async function r(...cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd.map((c) => (typeof c === 'number' ? String(c) : c))),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

export const toObj = (a) => {
  const o = {};
  for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = a[i + 1];
  return o;
};

const key = (label) => crypto.createHash('sha256').update(label + ':' + process.env.DATA_KEY).digest();

export const mac = (s) => crypto.createHmac('sha256', key('mac')).update(s).digest('hex');

export function enc(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key('enc'), iv);
  const d = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), d: d.toString('base64') };
}

export function dec(e) {
  const c = crypto.createDecipheriv('aes-256-gcm', key('enc'), Buffer.from(e.iv, 'base64'));
  c.setAuthTag(Buffer.from(e.tag, 'base64'));
  return JSON.parse(Buffer.concat([c.update(Buffer.from(e.d, 'base64')), c.final()]).toString('utf8'));
}

export const norm = (m) => String(m || '').toUpperCase().replace(/[^A-Z0-9/\-.]/g, '').slice(0, 30);

const rad = (x) => (x * Math.PI) / 180;
export function dist(a, b, c, d) {
  const R = 6371000, p = rad(c - a), q = rad(d - b);
  const x = Math.sin(p / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(q / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export async function getCfg() {
  const v = await r('GET', 'cfg');
  return v ? JSON.parse(v) : null;
}
export const setCfg = (c) => r('SET', 'cfg', JSON.stringify(c));

export const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex');

export function sign() {
  const p = Buffer.from(JSON.stringify({ exp: Date.now() + 2 * 3600 * 1000 })).toString('base64url');
  const s = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
  return p + '.' + s;
}
export function authed(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  const [p, s] = t.split('.');
  if (!p || !s) return false;
  const good = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
  const a = Buffer.from(s), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(p, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
export function passwordOk(input) {
  const h = (x) => crypto.createHash('sha256').update(String(x)).digest();
  return crypto.timingSafeEqual(h(input), h(process.env.ADMIN_PASSWORD));
}

export const ipOf = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

export async function limit(name, ip, max, seconds) {
  const k = `rl:${name}:${ip}`;
  const n = await r('INCR', k);
  if (n === 1) await r('EXPIRE', k, seconds);
  return n <= max;
}

export const send = (res, code, o) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(code).json(o);
};
export const fail = (res, code, error) => send(res, code, { error });
