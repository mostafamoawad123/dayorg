/* صديقك لتنظيم يومك — مجدول إشعارات الويب (Cloudflare Worker)
   ------------------------------------------------------------------
   بيرسل إشعار حقيقي للموبايل والتطبيق مقفول خالص.
   التطبيق (GitHub Pages) بيسجّل اشتراك المتصفح هنا، وبعدين بيبعت
   لكل مهمة ليها ميعاد: "ابعت الإشعار ده الساعة كذا". الـ Worker بيخزّن
   المواعيد في KV و cron بيشتغل كل دقيقة ويبعت اللي معاده.

   Bindings المطلوبة:
     SCHED  → KV namespace
   Cron trigger:
     * * * * *

   مفاتيح VAPID بتتولد أول مرة لوحدها وبتتخزن في KV (مفيش أسرار في الكود).
*/

const enc = new TextEncoder();

const ALLOW_ORIGIN = 'https://mostafamoawad123.github.io';
const SUBJECT = 'mailto:mwd77785@gmail.com';

/* ---------- helpers ---------- */
function b64u(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat() {
  let len = 0;
  for (let i = 0; i < arguments.length; i++) len += arguments[i].length;
  const out = new Uint8Array(len);
  let off = 0;
  for (let i = 0; i < arguments.length; i++) { out.set(arguments[i], off); off += arguments[i].length; }
  return out;
}
function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': ALLOW_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    }
  });
}
function uid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return b64u(b).replace(/[^A-Za-z0-9]/g, '').slice(0, 22);
}

/* ---------- VAPID keys (auto-generated once, kept in KV) ---------- */
async function getKeys(env) {
  let k = await env.SCHED.get('vapid', 'json');
  if (k && k.d && k.x && k.y) return k;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  k = { d: jwk.d, x: jwk.x, y: jwk.y };
  await env.SCHED.put('vapid', JSON.stringify(k));
  return k;
}
async function importVapidPrivate(k) {
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: k.d, x: k.x, y: k.y, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
}
function vapidPublic(k) {
  return b64u(concat(new Uint8Array([4]), unb64u(k.x), unb64u(k.y)));
}
async function vapidJwt(audience, keys) {
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64u(enc.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: SUBJECT
  })));
  const unsigned = header + '.' + payload;
  const key = await importVapidPrivate(keys);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return unsigned + '.' + b64u(sig);
}

/* ---------- payload encryption (RFC 8291, aes128gcm) ---------- */
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt, info: info }, key, len * 8);
  return new Uint8Array(bits);
}
async function encryptPayload(payloadObj, p256dh, auth) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = concat(enc.encode('WebPush: info\u0000'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\u0000'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\u0000'), 12);

  const record = concat(enc.encode(JSON.stringify(payloadObj)), new Uint8Array([2]));
  const ckey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, ckey, record));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

/* ---------- sending ---------- */
async function sendPush(sub, payloadObj, keys) {
  const body = await encryptPayload(payloadObj, sub.keys.p256dh, sub.keys.auth);
  const jwt = await vapidJwt(new URL(sub.endpoint).origin, keys);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': 'vapid t=' + jwt + ', k=' + vapidPublic(keys),
      'TTL': '86400',
      'Urgency': 'high',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream'
    },
    body: body
  });
  return res.status;
}

/* ---------- jobs ---------- */
function jobKey(at, sid, tag) {
  const pad = String(at).padStart(15, '0');
  return 'job:' + pad + ':' + sid + ':' + (tag || '');
}

async function cancelJobs(env, sid, tag) {
  const list = await env.SCHED.list({ prefix: 'job:' });
  const dels = [];
  for (const k of list.keys) {
    const parts = k.name.split(':');
    if (parts[2] === sid && parts[3] === (tag || '')) dels.push(env.SCHED.delete(k.name));
  }
  await Promise.all(dels);
  return dels.length;
}

async function runDue(env) {
  const now = Date.now();
  const list = await env.SCHED.list({ prefix: 'job:' });
  let sent = 0;
  for (const k of list.keys) {
    const at = Number(k.name.split(':')[1]);
    if (!at || at > now) continue;
    const job = await env.SCHED.get(k.name, 'json');
    await env.SCHED.delete(k.name);
    if (!job) continue;
    const sub = await env.SCHED.get('sub:' + job.sid, 'json');
    if (!sub) continue;
    try {
      const keys = await getKeys(env);
      const status = await sendPush(sub, { title: job.title, body: job.body, tag: job.tag, url: './' }, keys);
      if (status === 404 || status === 410) {
        await env.SCHED.delete('sub:' + job.sid);
      } else if (status >= 200 && status < 300) {
        sent++;
      }
    } catch (e) {
      /* keep going with the next job */
    }
  }
  return sent;
}

/* ---------- http ---------- */
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': ALLOW_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400'
        }
      });
    }
    const url = new URL(request.url);

    if (url.pathname === '/vapid' && request.method === 'GET') {
      const keys = await getKeys(env);
      return json({ key: vapidPublic(keys) });
    }

    if (request.method !== 'POST') return json({ error: 'method' }, 405);

    let body = {};
    try { body = await request.json(); } catch (e) { return json({ error: 'json' }, 400); }

    if (url.pathname === '/subscribe') {
      const sub = body.subscription;
      if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
        return json({ error: 'subscription' }, 400);
      }
      const sid = uid();
      await env.SCHED.put('sub:' + sid, JSON.stringify({
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        created: Date.now()
      }));
      return json({ sid: sid });
    }

    if (url.pathname === '/unsubscribe') {
      if (body.sid) {
        await cancelJobs(env, body.sid, body.tag);
        await env.SCHED.delete('sub:' + body.sid);
      }
      return json({ ok: true });
    }

    if (url.pathname === '/schedule') {
      const sid = body.sid;
      const at = Number(body.at);
      if (!sid || !at || !isFinite(at)) return json({ error: 'params' }, 400);
      const sub = await env.SCHED.get('sub:' + sid, 'json');
      if (!sub) return json({ error: 'no-sub' }, 404);
      if (body.tag) await cancelJobs(env, sid, body.tag);
      if (at <= Date.now()) return json({ ok: true, skipped: 'past' });
      await env.SCHED.put(jobKey(at, sid, body.tag || ''), JSON.stringify({
        sid: sid,
        at: at,
        title: String(body.title || 'صديقك لتنظيم يومك').slice(0, 80),
        body: String(body.body || '').slice(0, 120),
        tag: String(body.tag || '').slice(0, 40)
      }), { expirationTtl: Math.max(120, Math.ceil((at - Date.now()) / 1000) + 86400) });
      return json({ ok: true, at: at });
    }

    if (url.pathname === '/cancel') {
      if (!body.sid) return json({ error: 'sid' }, 400);
      const n = await cancelJobs(env, body.sid, body.tag);
      return json({ ok: true, cancelled: n });
    }

    if (url.pathname === '/test') {
      if (!body.sid) return json({ error: 'sid' }, 400);
      const sub = await env.SCHED.get('sub:' + body.sid, 'json');
      if (!sub) return json({ error: 'no-sub' }, 404);
      const keys = await getKeys(env);
      const status = await sendPush(sub, { title: 'صديقك لتنظيم يومك', body: 'إشعار تجريبي ✅', tag: 'test', url: './' }, keys);
      return json({ ok: status >= 200 && status < 300, status: status });
    }

    return json({ error: 'not-found' }, 404);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runDue(env));
  }
};
