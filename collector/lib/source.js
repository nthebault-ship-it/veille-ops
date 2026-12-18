/* Lecture d'une source : cherche un flux RSS/Atom, sinon un plan de site, sinon la page d'accueil/index.
   Retourne un statut honnête (index consulté / bloquée / partiellement accessible…) et la liste des pages candidates. */
const http = require('./http'), X = require('./extract');
const ARTICLE_HINT = /\/(20\d\d\/\d\d|news|actu|actualit|blog|press|presse|case|cas-|realisation|operation|campagne|campaign|article|insight|stories|story|work|projects?|nos-|a-la-une|publi|communiqu)/i;
const SKIP = /\.(jpe?g|png|gif|svg|webp|pdf|zip|mp4|css|js)(\?|$)|\/(tag|category|categorie|author|page|search|login|account|cart|privacy|cookie|terms|contact|about|mentions)/i;
async function discover(src, opts = {}) {
  const found = new Map(); const log = []; let readable = 0, blocked = [], statusKinds = new Set();
  const add = (url, text, date, via, summary) => { const c = X.canonical(url); if (!found.has(c)) found.set(c, {url, text: text || '', date: date || '', via, summary: summary || ''}); };
  // flux d'actualités public (ex. Google Actualités « site:strategies.fr ») pour les sources dont le site est fermé aux robots : titres et résumés seulement
  for (const f of src.flux || []) {
    const fr = await http.get(f, {accept: 'application/rss+xml,application/xml,text/xml'});
    if (fr.ok && /<(rss|feed|rdf)/i.test(fr.body.slice(0, 600))) { const it = X.parseFeed(fr.body); it.forEach(i => add(i.url, i.title, i.date, 'flux actualités', i.summary || i.title)); log.push('flux actualités ' + it.length + ' titres'); }
    else log.push('flux actualités indisponible');
  }
  for (const base of src.urls) {
    const r = await http.get(base);
    if (!r.ok) { statusKinds.add(r.kind); blocked.push({url: base, kind: r.kind, reason: r.reason}); continue; }
    const text = X.mainText(r.body), diag = X.diagnose(r.body, text);
    if (diag !== 'ok' && diag !== 'js_page') { statusKinds.add(diag); blocked.push({url: base, kind: diag, reason: 'page reçue (HTTP 200) mais ' + ({empty: 'vide', consent: 'page de consentement', captcha: 'défi anti-robot', paywall: 'réservée aux abonnés'}[diag] || diag)}); }
    else readable++;
    if (diag === 'js_page') statusKinds.add('js_page');
    const origin = new URL(r.url).origin;
    // 1) flux déclarés dans la page + chemins usuels
    const feeds = X.feedLinks(r.body, r.url); ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml'].forEach(p => feeds.push(origin + p));
    let gotFeed = false;
    for (const f of [...new Set(feeds)].slice(0, 4)) {
      const fr = await http.get(f, {accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml'});
      if (fr.ok && /<(rss|feed|rdf)/i.test(fr.body.slice(0, 600))) { X.parseFeed(fr.body).forEach(i => add(i.url, i.title, i.date, 'flux', i.summary)); gotFeed = true; log.push('flux ' + f); break; }
    }
    // 2) plan de site (index puis le sous-plan le plus récent), uniquement si autorisé par robots.txt
    if (!gotFeed) {
      const rob = await http.robots(origin); const cands = rob.sitemaps.length ? rob.sitemaps : [origin + '/sitemap.xml'];
      for (const sm of cands.slice(0, 2)) {
        const sr = await http.get(sm); if (!sr.ok || !/<(urlset|sitemapindex)/i.test(sr.body.slice(0, 800))) continue;
        let p = X.parseSitemap(sr.body); let urls = p.urls;
        if (!urls.length && p.subs.length) { const subs = p.subs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.url.localeCompare(a.url)).slice(0, 2); for (const s of subs) { const r2 = await http.get(s.url); if (r2.ok) urls = urls.concat(X.parseSitemap(r2.body).urls); } }
        urls.filter(u => u.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60).forEach(u => add(u.url, '', u.date, 'plan de site')); if (urls.length) { gotFeed = true; log.push('plan de site ' + sm); break; }
      }
    }
    // 3) liens de la page elle-même (toujours : sert de filet pour les pages sans flux)
    X.links(r.body, r.url).filter(l => new URL(l.url).origin === origin && !SKIP.test(l.url) && (ARTICLE_HINT.test(l.url) || l.text.length > 25)).slice(0, 80).forEach(l => add(l.url, l.text, '', 'page'));
  }
  let status;
  if (found.size && (blocked.length && !readable)) status = 'partiellement accessible (liste lue, pages en ' + [...statusKinds].join('/') + ')';
  else if (!readable && blocked.length) status = statusKinds.has('captcha') || statusKinds.has('blocked') ? 'bloquée' : statusKinds.has('rate_limited') ? 'indisponible temporairement' : statusKinds.has('paywall') ? 'réservée aux abonnés' : statusKinds.has('js_page') ? 'page JavaScript : liste non lisible' : 'non lisible (' + [...statusKinds].join(', ') + ')';
  else if (blocked.length) status = 'partiellement accessible'; else status = 'index consulté';
  return {status, blocked, pages: [...found.values()], via: log};
}
module.exports = {discover};
