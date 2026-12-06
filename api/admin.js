import { configured, r, toObj, getCfg, setCfg, mac, enc, dec, norm, dist, newId, sign, authed, passwordOk, limit, ipOf, send, fail } from './_lib.js';

const pub = (c) => c ? { code: c.code || '', title: c.title || '', lecturer: c.lecturer || '', radius: c.radius || 10, open: !!c.open, venueSet: c.lat != null, venueAcc: c.venueAcc ?? null, sessionId: c.sessionId } : null;
const num = (v) => typeof v === 'number' && isFinite(v);

export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'Method not allowed');
  if (!configured()) return fail(res, 500, 'Server is not configured.');
  try {
    const b = req.body || {};
    if (b.action === 'login') {
      if (!(await limit('login', ipOf(req), 8, 900))) return fail(res, 429, 'Too many attempts.');
      if (!passwordOk(b.password || '')) return fail(res, 401, 'Incorrect password.');
      return send(res, 200, { token: sign() });
    }
    if (!authed(req)) return fail(res, 401, 'Session expired.');

    let c = (await getCfg()) || { code: '', title: '', lecturer: '', radius: 10, open: false, lat: null, lng: null, sessionId: newId() };

    switch (b.action) {
      case 'state': {
        const [count, roster] = await Promise.all([r('HLEN', `rec:${c.sessionId}`), r('HLEN', 'roster')]);
        return send(res, 200, { cfg: pub(c), count, roster });
      }
      case 'save': {
        const code = String(b.code || '').trim().toUpperCase().slice(0, 20);
        if (!code) return fail(res, 400, 'Enter the course code.');
        const radius = [5, 10, 15, 20, 30].includes(b.radius) ? b.radius : 10;
        Object.assign(c, { code, title: String(b.title || '').trim().slice(0, 80), lecturer: String(b.lecturer || '').trim().slice(0, 60), radius });
        await setCfg(c);
        return send(res, 200, { cfg: pub(c) });
      }
      case 'venue': {
  if (
    !num(b.lat) ||
    !num(b.lng) ||
    Math.abs(b.lat) > 90 ||
    Math.abs(b.lng) > 180
  ) {
    return fail(res, 400, 'Invalid GPS coordinates.');
  }

  if (!num(b.acc) || b.acc <= 0 || b.acc > 15) {
    return fail(
      res,
      422,
      'GPS accuracy is insufficient. Move outdoors and try again. Required accuracy: 15 metres or better.'
    );
  }

  Object.assign(c, {
    lat: b.lat,
    lng: b.lng,
    venueAcc: Math.round(b.acc)
  });

  await setCfg(c);

  return send(res, 200, { cfg: pub(c) });
}
      }
      case 'dist': {
        if (c.lat == null || !num(b.lat) || !num(b.lng)) return send(res, 200, { distance: null });
        return send(res, 200, { distance: Math.round(dist(b.lat, b.lng, c.lat, c.lng)) });
      }
      case 'toggle': {
        if (!c.code || c.lat == null) return fail(res, 409, 'Save the class details and set the venue first.');
        c.open = !c.open;
        await setCfg(c);
        return send(res, 200, { cfg: pub(c) });
      }
      case 'newSession': {
        Object.assign(c, { sessionId: newId(), open: false });
        await setCfg(c);
        return send(res, 200, { cfg: pub(c) });
      }
      
case 'roster': {
  const raw = String(b.text || '').trim();

  // An empty submission deliberately clears the class list.
  if (!raw) {
    await r('DEL', 'roster');
    return send(res, 200, { roster: 0 });
  }

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  if (lines.length > 3000) {
    return fail(res, 400, 'Class list cannot exceed 3000 students.');
  }

  const entries = new Map();

  for (let i = 0; i < lines.length; i++) {
    const [m, ...n] = lines[i].split(',');
    const matric = norm(m);

    if (matric.length < 3) {
      return fail(res, 400, `Invalid matric number on line ${i + 1}.`);
    }

    const name = n.join(',').trim().slice(0, 80);
    entries.set(
      mac(matric),
      JSON.stringify(enc({ n: name }))
    );
  }

  const tempKey = `roster:tmp:${newId()}`;
  const pairs = [];

  for (const [hash, value] of entries) {
    pairs.push(hash, value);
  }

  try {
    // Build the replacement without touching the active roster.
    for (let i = 0; i < pairs.length; i += 200) {
      await r('HSET', tempKey, ...pairs.slice(i, i + 200));
    }

    // Redis RENAME switches the active roster atomically.
    await r('RENAME', tempKey, 'roster');

    return send(res, 200, { roster: entries.size });
  } catch (e) {
    // Clean up an incomplete temporary roster.
    try {
      await r('DEL', tempKey);
    } catch {}

    throw e;
  }
}
      case 'records': {
        const all = toObj(await r('HGETALL', `rec:${c.sessionId}`));
        const out = [];
        for (const v of Object.values(all)) {
          try {
            const o = JSON.parse(v), p = dec(o.p);
            out.push({ name: p.name, matric: p.matric, ts: o.ts, dist: o.dist, acc: o.acc, flags: o.flags || [] });
          } catch { /* skip unreadable record */ }
        }
        out.sort((a, z) => a.ts - z.ts);
        return send(res, 200, { records: out, course: c.code, lecturer: c.lecturer });
      }
      default:
        return fail(res, 400, 'Unknown action.');
    }
  } catch (e) { fail(res, 500, 'Server error.'); }
}
