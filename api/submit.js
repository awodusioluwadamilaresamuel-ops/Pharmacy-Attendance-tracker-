import { configured, getCfg, r, mac, enc, dec, norm, dist, limit, ipOf, send, fail } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'Method not allowed');
  if (!configured()) return fail(res, 500, 'Server is not configured.');
  try {
    if (!(await limit('submit', ipOf(req), 30, 600))) return fail(res, 429, 'Too many attempts. Please wait and try again.');
    const b = req.body || {};
    const matric = norm(b.matric);
    let name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const did = String(b.did || '');
    const { lat, lng, acc, ts } = b;
    if (matric.length < 3) return fail(res, 400, 'Enter a valid matric number.');
    if (!/^[a-f0-9]{16,64}$/.test(did)) return fail(res, 400, 'Invalid device.');
    if (![lat, lng, acc, ts].every((v) => typeof v === 'number' && isFinite(v)) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail(res, 400, 'Invalid location.');
    if (Math.abs(Date.now() - ts) > 30000) return fail(res, 400, 'Location reading is out of date. Please check your location again.');

    const c = await getCfg();
    if (!c || !c.open || c.lat == null) return fail(res, 409, 'Attendance is not open.');
    if (!(acc > 0 && acc <= 15)) return fail(res, 422, 'GPS accuracy is too low. Move to open sky and try again.');
    const d = dist(lat, lng, c.lat, c.lng);
    if (d > c.radius) return fail(res, 422, 'You are not within the permitted area.');

    const mh = mac(matric);

const rosterCheck = await r(
  'EVAL',
  "local n = redis.call('HLEN', KEYS[1]); if n == 0 then return {0, ''} end; local v = redis.call('HGET', KEYS[1], ARGV[1]); return {n, v or ''}",
  1,
  'roster',
  mh
);

if (Number(rosterCheck[0]) > 0) {
  if (!rosterCheck[1]) {
    return fail(res, 403, 'This matric number is not on the class list.');
  }

  const rn = dec(JSON.parse(rosterCheck[1])).n;
  if (rn) name = rn;
}
    if (name.length < 2) return fail(res, 400, 'Enter your full name.');

    const s = c.sessionId;
    const flags = [];
    if ((await r('HSETNX', `dev:${s}`, did, mh)) === 0) {
      const other = await r('HGET', `dev:${s}`, did);
      if (other !== mh) return fail(res, 403, 'This device has already been used for another student.');
    }
    const coord = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if ((await r('HSETNX', `loc:${s}`, coord, mh)) === 0) flags.push('Identical coordinates to another student');
    if (acc < 1) flags.push('Unusually exact GPS accuracy');

    const rec = {
  ts: Date.now(),
  dist: Math.round(d * 10) / 10,
  acc: Math.round(acc),
  flags,
  p: enc({ name, matric })
};

const saved = await r(
  'EVAL',
  "local n = redis.call('HLEN', KEYS[1]); if n > 0 and not redis.call('HGET', KEYS[1], ARGV[1]) then return -1 end; return redis.call('HSETNX', KEYS[2], ARGV[1], ARGV[2])",
  2,
  'roster',
  `rec:${s}`,
  mh,
  JSON.stringify(rec)
);

if (Number(saved) === -1) {
  return fail(res, 403, 'This matric number is not on the class list.');
}

if (Number(saved) === 0) {
  return fail(res, 409, 'Attendance already recorded for this session.');
}

    send(res, 200, { ok: true, sessionId: s });
  } catch (e) {
    fail(res, 500, 'Server error.');
  }
}
