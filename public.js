import { configured, getCfg, send, fail } from './_lib.js';

export default async function handler(req, res) {
  if (!configured()) return fail(res, 500, 'Server is not configured.');
  try {
    const c = await getCfg();
    if (!c || !c.code || c.lat == null) return send(res, 200, { configured: false, open: false });
    send(res, 200, { configured: true, code: c.code, title: c.title, lecturer: c.lecturer, radius: c.radius, open: !!c.open, sessionId: c.sessionId });
  } catch (e) { fail(res, 500, 'Server error.'); }
}
