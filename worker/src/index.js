// LOOP 공용 라이브러리 API (Cloudflare Worker + D1)
// 규칙: 남의 항목은 못 고침 · 한 사람은 영상·태그마다 버전 하나 (G1·G2는 따로) · 신고 3번이면 숨김 · 관리자는 숨기기/삭제/★
// 사람 구분은 로그인 없이 기기 키(X-Key, 앱이 처음 열릴 때 만든 랜덤 값)의 해시로 해요.
const PARTS = ['G1', 'G2', 'DR', 'BA', 'KEY', 'BAND'];   // 세션: 기타1·기타2·드럼·베이스·키보드·밴드(보컬/합주)
const DAY_LIMIT = 30, IP_DAY_LIMIT = 60, HIDE_AT = 3;

const enc = new TextEncoder();
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', enc.encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function same(a, b) { if (!a || !b || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

function cors(req, env) {
  const o = req.headers.get('Origin') || '', ok = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).includes(o);
  return ok ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Key,X-Admin', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : { Vary: 'Origin' };
}
const json = (h, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

function clean(b) {
  const vid = String(b.vid || ''), title = String(b.title || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  const f = +b.f, bpm = Math.round(+b.bpm * 10) / 10, beats = Math.round(+b.beats);
  if (!/^[\w-]{11}$/.test(vid)) return 'vid';
  if (!(f >= 0 && f < 36000)) return 'f';
  if (!(bpm >= 30 && bpm <= 260)) return 'bpm';
  if (!(beats >= 1 && beats <= 8)) return 'beats';
  const part = PARTS.includes(b.part) ? b.part : 'BAND';
  return { vid, title, f: Math.round(f * 1000) / 1000, bpm, beats, part };
}
async function quota(env, k, lim) {
  const day = new Date().toISOString().slice(0, 10);
  const r = await env.DB.prepare('INSERT INTO quota(k,day,n) VALUES(?,?,1) ON CONFLICT(k,day) DO UPDATE SET n=n+1 RETURNING n').bind(k, day).first();
  return r.n <= lim;
}
const row = (e, me, admin) => ({ id: e.id, vid: e.vid, title: e.title, f: e.f, bpm: e.bpm, beats: e.beats, part: e.part || 'BAND', uses: e.uses, pinned: !!e.pinned, mine: e.owner === me, ...(admin ? { hidden: !!e.hidden, reports: e.reports } : {}) });

export default {
  async fetch(req, env) {
    const h = cors(req, env), url = new URL(req.url), p = url.pathname.replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const key = req.headers.get('X-Key') || '', me = /^[\w-]{16,64}$/.test(key) ? await sha(key) : '';
    const admin = same(req.headers.get('X-Admin') || '', env.ADMIN_KEY || '');
    try {
      if (p === '/' && req.method === 'GET') return json(h, { ok: true, app: 'loop-library' });
      if (p === '/admin' && req.method === 'GET') return json(h, { admin }, admin ? 200 : 403);

      if (p === '/entries' && req.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM entries' + (admin ? '' : ' WHERE hidden=0 OR owner=?') + ' ORDER BY vid, part, pinned DESC, uses DESC, id').bind(...(admin ? [] : [me])).all();
        return json(h, { entries: results.map(e => row(e, me, admin)) });
      }
      // 쓰기는 허용된 사이트에서만
      if (!h['Access-Control-Allow-Origin']) return json(h, { error: 'origin' }, 403);
      if (!me) return json(h, { error: 'key' }, 400);

      if (p === '/entries' && req.method === 'POST') {
        const b = clean(await req.json()); if (typeof b === 'string') return json(h, { error: 'bad ' + b }, 400);
        const ip = req.headers.get('CF-Connecting-IP') || '';
        if (!admin && (!(await quota(env, 'k:' + me, DAY_LIMIT)) || !(await quota(env, 'ip:' + ip, IP_DAY_LIMIT)))) return json(h, { error: 'limit' }, 429);
        const now = Date.now();
        const e = await env.DB.prepare(`INSERT INTO entries(vid,title,f,bpm,beats,part,owner,created,updated) VALUES(?,?,?,?,?,?,?,?,?)
          ON CONFLICT(vid,owner,part) DO UPDATE SET title=excluded.title,f=excluded.f,bpm=excluded.bpm,beats=excluded.beats,updated=excluded.updated RETURNING *`)
          .bind(b.vid, b.title, b.f, b.bpm, b.beats, b.part, me, now, now).first();
        return json(h, { entry: row(e, me, admin) });
      }
      const m = p.match(/^\/entries\/(\d+)(\/(use|report))?$/); if (!m) return json(h, { error: 'not found' }, 404);
      const id = +m[1], e = await env.DB.prepare('SELECT * FROM entries WHERE id=?').bind(id).first();
      if (!e) return json(h, { error: 'not found' }, 404);
      const own = e.owner === me;

      if (m[3] === 'use' && req.method === 'POST') { await env.DB.prepare('UPDATE entries SET uses=uses+1 WHERE id=?').bind(id).run(); return json(h, { ok: true }); }
      if (m[3] === 'report' && req.method === 'POST') {
        if (own) return json(h, { ok: true });
        const r = await env.DB.prepare('INSERT OR IGNORE INTO reports(entry_id,owner) VALUES(?,?)').bind(id, me).run();
        if (r.meta.changes) await env.DB.prepare('UPDATE entries SET reports=reports+1, hidden=CASE WHEN reports+1>=? AND pinned=0 THEN 1 ELSE hidden END WHERE id=?').bind(HIDE_AT, id).run();
        return json(h, { ok: true });
      }
      if (!m[3] && req.method === 'DELETE') {
        if (!own && !admin) return json(h, { error: 'forbidden' }, 403);
        await env.DB.batch([env.DB.prepare('DELETE FROM reports WHERE entry_id=?').bind(id), env.DB.prepare('DELETE FROM entries WHERE id=?').bind(id)]);
        return json(h, { ok: true });
      }
      if (!m[3] && req.method === 'PATCH') {
        const b = await req.json();
        if (('pinned' in b || 'hidden' in b) && !admin) return json(h, { error: 'forbidden' }, 403);
        if (!own && !admin) return json(h, { error: 'forbidden' }, 403);
        const n = { ...e };
        if ('f' in b || 'bpm' in b || 'beats' in b || 'title' in b || 'part' in b) { const c = clean({ ...e, ...b, vid: e.vid }); if (typeof c === 'string') return json(h, { error: 'bad ' + c }, 400); Object.assign(n, c); }
        if (n.part !== e.part && await env.DB.prepare('SELECT 1 FROM entries WHERE vid=? AND owner=? AND part=?').bind(e.vid, e.owner, n.part).first()) return json(h, { error: 'exists' }, 409);
        if ('pinned' in b) { n.pinned = b.pinned ? 1 : 0; if (n.pinned) n.hidden = 0; }
        if ('hidden' in b) n.hidden = b.hidden ? 1 : 0;
        const stmts = [];
        if (n.pinned && (!e.pinned || n.part !== e.part)) stmts.push(env.DB.prepare('UPDATE entries SET pinned=0 WHERE vid=? AND part=? AND id<>?').bind(e.vid, n.part, id)); // ★는 영상·태그마다 하나
        stmts.push(env.DB.prepare('UPDATE entries SET title=?,f=?,bpm=?,beats=?,part=?,pinned=?,hidden=?,reports=CASE WHEN ?=0 THEN 0 ELSE reports END,updated=? WHERE id=?')
          .bind(n.title, n.f, n.bpm, n.beats, n.part || 'BAND', n.pinned, n.hidden, n.hidden, Date.now(), id));
        await env.DB.batch(stmts);
        return json(h, { entry: row(await env.DB.prepare('SELECT * FROM entries WHERE id=?').bind(id).first(), me, admin) });
      }
      return json(h, { error: 'method' }, 405);
    } catch (err) { return json(h, { error: 'server' }, 500); }
  }
};
