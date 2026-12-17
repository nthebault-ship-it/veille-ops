/* Accès réseau poli : agent honnête, robots.txt, délai par domaine, taille limitée, statuts précis.
   Aucun contournement : pas de proxy rotatif, pas de faux navigateur, pas de cookie emprunté, pas de CAPTCHA. */
const UA = 'VeilleOPS-TF1PUB/1.0 (veille publique des operations speciales; +https://github.com/nthebault-ship-it/veille-ops)';
const MAX_BYTES = 2 * 1024 * 1024, TIMEOUT = 20000;
const hostNext = new Map();            // domaine -> prochain créneau autorisé
const robotsCache = new Map();         // domaine -> {rules, delay, sitemaps}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function polite(host, delay) {
  const now = Date.now(), at = Math.max(now, hostNext.get(host) || 0);
  hostNext.set(host, at + Math.max(1000, delay || 0));
  if (at > now) await sleep(at - now);
}
async function readLimited(res) {
  const reader = res.body.getReader(), chunks = []; let n = 0;
  for (;;) { const {done, value} = await reader.read(); if (done) break; n += value.length; chunks.push(value); if (n > MAX_BYTES) { try { await reader.cancel(); } catch (e) {} break; } }
  return Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
}
function parseRobots(txt) {
  const rules = [], sitemaps = []; let delay = 0, applies = false, seenGroup = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'sitemap') { sitemaps.push(v); continue; }
    if (k === 'user-agent') { if (seenGroup) { applies = false; seenGroup = false; } if (v === '*' || /veilleops/i.test(v)) applies = true; continue; }
    seenGroup = true;
    if (!applies) continue;
    if (k === 'disallow' && v) rules.push({allow: false, path: v}); else if (k === 'allow' && v) rules.push({allow: true, path: v});
    else if (k === 'crawl-delay') delay = Math.min(10, Number(v) || 0) * 1000;
  }
  return {rules, delay, sitemaps};
}
function allowedBy(rob, pathname) {
  let best = null;
  for (const r of rob.rules) { const p = r.path.replace(/\*/g, '.*').replace(/\$$/, '$'); if (new RegExp('^' + p.replace(/[?+()[\]{}|^]/g, '\\$&').replace(/\\\.\*/g, '.*')).test(pathname)) { if (!best || r.path.length >= best.path.length) best = r; } }
  return !best || best.allow;
}
async function robots(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rob = {rules: [], delay: 0, sitemaps: []};
  try { const r = await fetch(origin + '/robots.txt', {headers: {'user-agent': UA}, signal: AbortSignal.timeout(10000)}); if (r.ok) rob = parseRobots(await readLimited(r)); } catch (e) {}
  robotsCache.set(origin, rob); return rob;
}
/* Résultat : {ok, status, kind, url, body, retryAfter, reason}. kind = ok | robots | rate_limited | blocked | captcha | paywall | consent | missing | error | not_html */
async function get(url, opts = {}) {
  let u; try { u = new URL(url); } catch (e) { return {ok: false, kind: 'error', reason: 'adresse invalide', url}; }
  if (!/^https?:$/.test(u.protocol)) return {ok: false, kind: 'error', reason: 'protocole refusé', url};
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(u.hostname) || u.hostname.endsWith('.local')) return {ok: false, kind: 'error', reason: 'adresse non publique', url};
  const rob = await robots(u.origin);
  if (!opts.noRobots && !allowedBy(rob, u.pathname + u.search)) return {ok: false, kind: 'robots', reason: 'interdit par robots.txt', url};
  await polite(u.host, rob.delay);
  try {
    const res = await fetch(url, {headers: {'user-agent': UA, accept: opts.accept || 'text/html,application/xhtml+xml,application/xml,application/rss+xml,text/xml;q=0.9,*/*;q=0.5', 'accept-language': 'fr,en;q=0.8'}, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT)});
    const final = res.url || url; let fu; try { fu = new URL(final); } catch (e) { fu = u; }
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(fu.hostname)) return {ok: false, kind: 'error', reason: 'redirection vers une adresse non publique', url};
    const ra = res.headers.get('retry-after');
    if (res.status === 429 || res.status === 503) return {ok: false, status: res.status, kind: 'rate_limited', retryAfter: ra || '', reason: 'limitation temporaire', url: final};
    if (res.status === 401 || res.status === 403) { const b = await readLimited(res).catch(() => ''); return {ok: false, status: res.status, kind: /captcha|challenge|cf-chl|just a moment|are you a robot|datadome|perimeterx/i.test(b) ? 'captcha' : 'blocked', reason: 'accès refusé (HTTP ' + res.status + ')', url: final}; }
    if (res.status === 404 || res.status === 410) return {ok: false, status: res.status, kind: 'missing', reason: 'page absente ou déplacée', url: final};
    if (!res.ok) return {ok: false, status: res.status, kind: 'error', reason: 'HTTP ' + res.status, url: final};
    const ct = String(res.headers.get('content-type') || '');
    if (!opts.any && !/html|xml|json|text/i.test(ct)) return {ok: false, status: res.status, kind: 'not_html', reason: 'contenu non texte', url: final};
    const body = await readLimited(res);
    return {ok: true, status: res.status, kind: 'ok', url: final, body, contentType: ct, etag: res.headers.get('etag') || '', lastModified: res.headers.get('last-modified') || ''};
  } catch (e) { return {ok: false, kind: 'error', reason: String(e && e.name === 'TimeoutError' ? 'délai dépassé' : (e && e.cause && e.cause.code) || e.message || e).slice(0, 80), url}; }
}
module.exports = {get, robots, parseRobots, allowedBy, UA};
