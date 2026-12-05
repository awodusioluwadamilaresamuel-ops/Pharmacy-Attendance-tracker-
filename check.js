import { configured, getCfg, dist, limit, ipOf, send, fail } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'Method not allowed');
  if (!configured()) return fail(res, 500, 'Server is not configured.');
  try {
    if (!(await limit('check', ipOf(req), 90, 60))) return fail(res, 429, 'Too many requests.');
    const { lat, lng, acc } = req.body || {};
    if (![lat, lng, acc].every((v) => typeof v === 'number' && isFinite(v)) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail(res, 400, 'Invalid location.');
    const c = await getCfg();
    if (!c || !c.open || c.lat == null) return fail(res, 409, 'Attendance is not open.');
    let d = dist(lat, lng, c.lat, c.lng);
    const inRange = d <= c.radius && acc > 0 && acc <= 15;
    d = d > 100 ? Math.round(d / 10) * 10 : Math.round(d * 10) / 10;
    send(res, 200, { distance: d, radius: c.radius, inRange });
  } catch (e) { fail(res, 500, 'Server error.'); }
}
