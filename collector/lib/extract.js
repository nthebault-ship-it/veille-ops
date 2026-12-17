/* Extraction sans dépendance : texte utile, métadonnées, liens, flux, plans de site, diagnostic de page. */
const crypto = require('crypto');
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', times: '×', euro: '€', ocirc: 'ô', icirc: 'î', ucirc: 'û', ugrave: 'ù', ouml: 'ö', uuml: 'ü', auml: 'ä', szlig: 'ß', ntilde: 'ñ', iacute: 'í', oacute: 'ó', aacute: 'á', uacute: 'ú'};
const dec = s => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => { if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; } return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m; });
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 20);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function metaOf(html) {
  const m = {}; const re = /<meta\s+[^>]*>/gi; let x;
  while ((x = re.exec(html))) { const t = x[0], k = (/(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(t) || [])[1], v = (/content\s*=\s*["']([^"']*)["']/i.exec(t) || [])[1]; if (k && v !== undefined && m[k.toLowerCase()] === undefined) m[k.toLowerCase()] = dec(v); }
  const canon = /<link[^>]+rel\s*=\s*["']canonical["'][^>]*>/i.exec(html); if (canon) { const h = /href\s*=\s*["']([^"']+)["']/i.exec(canon[0]); if (h) m.canonical = h[1]; }
  return m;
}
function jsonLd(html) {
  const out = []; const re = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi; let x;
  while ((x = re.exec(html))) { try { const j = JSON.parse(x[1].trim()); (Array.isArray(j) ? j : j['@graph'] || [j]).forEach(o => o && typeof o === 'object' && out.push(o)); } catch (e) {} }
  return out;
}
function isoDate(s) { if (!s) return ''; const d = new Date(String(s).trim()); return Number.isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > 2100 ? '' : d.toISOString().slice(0, 10); }
function dates(html, meta) {
  const ld = jsonLd(html), pub = []; let mod = '';
  ld.forEach(o => { if (o.datePublished) pub.push(o.datePublished); if (o.dateModified) mod = o.dateModified; });
  const p = isoDate(meta['article:published_time'] || meta['og:article:published_time'] || meta['date'] || meta['pubdate'] || meta['dc.date'] || pub[0] || (/<time[^>]+datetime\s*=\s*["']([^"']+)["']/i.exec(html) || [])[1]);
  return {published: p, modified: isoDate(meta['article:modified_time'] || mod)};
}
function mainText(html) {
  let h = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template|svg|iframe|form|nav|header|footer|aside|button)\b[\s\S]*?<\/\1>/gi, ' ');
  const art = /<article\b[\s\S]*?<\/article>/i.exec(h) || /<main\b[\s\S]*?<\/main>/i.exec(h); if (art && art[0].length > 400) h = art[0];
  h = h.replace(/<\/(p|div|li|h[1-6]|tr|section|blockquote)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  return dec(h).replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').split('\n').map(l => l.trim()).filter(l => l.length > 2).join('\n');
}
const titleOf = (html, meta) => dec((meta['og:title'] || (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || (/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || [])[1] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
function absUrl(href, base) { try { const u = new URL(dec(href), base); u.hash = ''; if (!/^https?:$/.test(u.protocol)) return ''; return u.href; } catch (e) { return ''; } }
const TRACK = /^(utm_|fbclid|gclid|mc_|ref$|source$|cmp|at_)/i;
function canonical(u) { try { const x = new URL(u); x.hash = ''; [...x.searchParams.keys()].forEach(k => TRACK.test(k) && x.searchParams.delete(k)); x.hostname = x.hostname.replace(/^www\./, ''); let p = x.pathname.replace(/\/+$/, '') || '/'; x.pathname = p; return x.href.replace(/\/$/, ''); } catch (e) { return u; } }
function links(html, base) {
  const out = new Map(); const re = /<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi; let x;
  while ((x = re.exec(html))) { const u = absUrl(x[1], base); if (!u) continue; const t = dec(x[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); if (!out.has(u) || (t.length > out.get(u).length)) out.set(u, t); }
  return [...out].map(([url, text]) => ({url, text}));
}
function feedLinks(html, base) {
  const out = []; const re = /<link[^>]+type\s*=\s*["']application\/(?:rss|atom)\+xml["'][^>]*>/gi; let x;
  while ((x = re.exec(html))) { const h = /href\s*=\s*["']([^"']+)["']/i.exec(x[0]); if (h) { const u = absUrl(h[1], base); if (u) out.push(u); } }
  return [...new Set(out)];
}
function parseFeed(xml) {
  const items = []; const re = /<(item|entry)\b[\s\S]*?<\/\1>/gi; let x;
  while ((x = re.exec(xml))) {
    const b = x[0], g = t => { const m = new RegExp('<' + t + '\\b[^>]*>([\\s\\S]*?)</' + t + '>', 'i').exec(b); return m ? dec(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : ''; };
    const lk = /<link\b[^>]*href\s*=\s*["']([^"']+)["']/i.exec(b); const url = lk ? lk[1] : g('link') || g('guid');
    items.push({url, title: g('title'), date: isoDate(g('pubDate') || g('published') || g('updated') || g('dc:date')), summary: g('description') || g('summary') || g('content:encoded')});
  }
  return items.filter(i => /^https?:\/\//.test(i.url));
}
function parseSitemap(xml) {
  const urls = [], subs = []; let x; const re = /<(url|sitemap)\b[\s\S]*?<\/\1>/gi;
  while ((x = re.exec(xml))) { const loc = (/<loc>\s*([^<\s]+)\s*<\/loc>/i.exec(x[0]) || [])[1], lm = (/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i.exec(x[0]) || [])[1]; if (!loc) continue; (x[1].toLowerCase() === 'sitemap' ? subs : urls).push({url: dec(loc), date: isoDate(lm)}); }
  return {urls, subs};
}
/* Diagnostic d'une page reçue en HTTP 200 : un 200 vide, une page de consentement ou une page JavaScript ne valent pas lecture. */
function diagnose(html, text) {
  const t = text || ''; const low = String(html || '').toLowerCase();
  if (t.length < 400) {
    if (/captcha|cf-chl|just a moment|verify you are human|are you a robot|access denied/.test(low)) return 'captcha';
    if (/cookie|consent|consentement|datenschutz|privacy choices/.test(low) && t.length < 250) return 'consent';
    if (/enable javascript|activez javascript|<div id=["'](root|app|__next|__nuxt)["']/.test(low) || (low.match(/<script/g) || []).length > 8) return 'js_page';
    return 'empty';
  }
  if (/(subscribe to (read|continue)|abonnez-vous pour (lire|continuer)|reserved for (our )?subscribers|réservé aux abonnés|paywall|sign in to read)/.test(low) && t.length < 1800) return 'paywall';
  return 'ok';
}
const hashText = text => sha(norm(text).slice(0, 20000));
module.exports = {dec, sha, norm, metaOf, jsonLd, dates, mainText, titleOf, absUrl, canonical, links, feedLinks, parseFeed, parseSitemap, diagnose, hashText, isoDate};
