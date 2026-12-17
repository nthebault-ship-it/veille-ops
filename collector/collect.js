#!/usr/bin/env node
/* Collecteur Veille OPS — SANS IA, SANS mot de passe d'équipe.
   Usage : COLLECT_PASS=… node collector/collect.js [--sources sources.json] [--only id1,id2] [--max-pages 12] [--today AAAA-MM-JJ] [--dry]
   Sortie : collector-data/{registre.enc.json, lot-AAAA-MM-JJ.enc.json} (chiffrés) + rapport texte sans donnée métier. */
const fs = require('fs'), path = require('path');
const X = require('./lib/extract'), S = require('./lib/score'), http = require('./lib/http'), {discover} = require('./lib/source'), store = require('./lib/store');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const TODAY = opt('today', new Date().toISOString().slice(0, 10)), MAXP = +opt('max-pages', 12), DRY = !!opt('dry', false), ONLY = String(opt('only', '')).split(',').filter(Boolean);
const srcFile = opt('sources', path.join(__dirname, 'sources.json')), dataDir = opt('data', store.DIR);
const SRC = JSON.parse(fs.readFileSync(srcFile, 'utf8')).sources.filter(s => !ONLY.length || ONLY.includes(s.id));
const DAYS = 60;
(async () => {
  const reg = store.readEnc('registre.enc.json', dataDir) || {v: 1, sources: {}, pages: {}, runs: []};
  const known = store.readEnc('known.enc.json', dataDir) || {urls: {}, titles: {}};
  const t0 = Date.now(), cands = [], rapport = [], stats = {requetes: 0, pages_lues: 0, inchangees: 0, deja_connues: 0};
  /* Page illisible mais titre + résumé publics dans le flux : on garde une piste « indice » (lecture NON complète, jamais une preuve). */
  const lueSeulementFlux = (p, c, s, why) => { if (!p.summary || reg.pages[c].hashFlux === X.hashText(p.text + p.summary)) return; reg.pages[c].hashFlux = X.hashText(p.text + p.summary); const sc = S.score(p.text, p.summary, {}); cands.push({id: X.sha(c), url: p.url, canon: c, src: s.id, srcName: s.nom, pays: s.pays, groupe: s.groupe, title: p.text, date: p.date, dateKind: S.dateKind(p.date, TODAY, DAYS), kind: 'indice', lecture: 'resume_flux_seulement:' + why, score: Math.max(0, sc.score - 15), signaux: {m: sc.mech, p: sc.prog, s: sc.strong, x: sc.cross}, doublon: (known.titles[X.norm(p.text)] || {}).id || '', preuves: S.evidence(p.summary), extrait: S.extract(p.summary, 60), image: ''}); };
  for (const s of SRC) {
    const d = await discover(s); const prev = reg.sources[s.id] || {};
    let lues = 0, nouvelles = 0, lienNeuf = 0;
    const pages = d.pages.filter(p => !p.date || X.dateKind ? true : true);
    // tri : récentes d'abord (date connue), puis ordre de découverte
    pages.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    for (const p of pages) {
      if (lues >= MAXP) break;
      if (s.filtre && !new RegExp(s.filtre, 'i').test((p.text || '') + ' ' + (p.summary || '') + ' ' + p.url)) continue;   // presse pro : on ne lit que ce qui parle des régies suivies
      const c = X.canonical(p.url); const pg = reg.pages[c];
      if (known.urls[c] && !pg) { stats.deja_connues++; reg.pages[c] = {first: TODAY, src: s.id, known: known.urls[c].id}; continue; }
      if (pg && pg.hash && pg.checked === TODAY) continue;
      if (p.date && Date.parse(TODAY) - Date.parse(p.date) > 400 * 864e5 && !pg) continue;   // très ancien et jamais vu : hors fenêtre de la veille courante
      lienNeuf++;
      const r = await http.get(p.url); stats.requetes++; lues++;
      if (!r.ok) { reg.pages[c] = Object.assign(pg || {first: TODAY, src: s.id}, {checked: TODAY, err: r.kind}); lueSeulementFlux(p, c, s, r.kind); continue; }
      const text = X.mainText(r.body), diag = X.diagnose(r.body, text);
      if (diag !== 'ok') { reg.pages[c] = Object.assign(pg || {first: TODAY, src: s.id}, {checked: TODAY, err: diag}); lueSeulementFlux(p, c, s, diag); continue; }
      stats.pages_lues++;
      const meta = X.metaOf(r.body), dt = X.dates(r.body, meta), title = X.titleOf(r.body, meta), h = X.hashText(text);
      if (pg && pg.hash === h) { pg.checked = TODAY; stats.inchangees++; continue; }
      const date = dt.published || p.date || '', dk = S.dateKind(date, TODAY, DAYS), sc = S.score(title, text, {dateKind: dk, url: p.url});
      const kind = pg && pg.hash ? 'modifiee' : 'nouvelle';
      reg.pages[c] = {first: pg ? pg.first : TODAY, src: s.id, hash: h, checked: TODAY, date, title: title.slice(0, 140)};
      const titleKnown = known.titles[X.norm(title)];
      nouvelles++;
      cands.push({id: X.sha(c), url: p.url, canon: c, src: s.id, srcName: s.nom, pays: s.pays, groupe: s.groupe, title, date, dateKind: dk, modified: dt.modified, kind, score: sc.score, signaux: {m: sc.mech, p: sc.prog, s: sc.strong, x: sc.cross}, doublon: titleKnown ? titleKnown.id : '', preuves: S.evidence(text), extrait: S.extract(text), image: meta['og:image'] ? X.absUrl(meta['og:image'], r.url) : ''});
    }
    reg.sources[s.id] = {status: d.status, via: d.via.join(' ; '), pagesTrouvees: d.pages.length, lues, nouvelles, checked: TODAY, firstOk: prev.firstOk || (d.status === 'index consulté' ? TODAY : ''), blocked: d.blocked};
    rapport.push({id: s.id, nom: s.nom, groupe: s.groupe, status: d.status, trouvees: d.pages.length, lues, nouvelles, motifs: [...new Set(d.blocked.map(b => b.reason))].join(' | ')});
  }
  // file d'attente : ordre de priorité (concurrents directs, score), + 10 % de réserve exploration (scores faibles mais atypiques : signal « ×» ou source non-FR/EN)
  const unique = new Map(); cands.forEach(c => { const o = unique.get(c.canon); if (!o || c.score > o.score) unique.set(c.canon, c); });
  const all = [...unique.values()].sort((a, b) => (b.groupe === 'A') - (a.groupe === 'A') || b.score - a.score);
  const N = +opt('lot', 50), main = all.filter(c => !c.doublon).slice(0, Math.ceil(N * 0.9)), rest = all.filter(c => !main.includes(c));
  const explo = rest.filter(c => !c.doublon).sort((a, b) => (b.signaux.x + (b.pays !== 'France' && b.pays !== 'Royaume-Uni' ? 1 : 0)) - (a.signaux.x + (a.pays !== 'France' && a.pays !== 'Royaume-Uni' ? 1 : 0))).slice(0, N - main.length);
  const lot = {v: 1, date: TODAY, fenetreJours: DAYS, candidats: main.concat(explo).map(c => Object.assign({}, c, {reserve: explo.includes(c)})), doublons: all.filter(c => c.doublon).map(c => ({url: c.url, deja: c.doublon})), attente: rest.length - explo.length};
  const run = {date: TODAY, sec: Math.round((Date.now() - t0) / 1000), sources: SRC.length, ok: rapport.filter(r => r.status === 'index consulté').length, stats, candidats: lot.candidats.length, doublons: lot.doublons.length};
  reg.runs.push(run); reg.runs = reg.runs.slice(-24);
  if (!DRY) { store.writeEnc('registre.enc.json', reg, dataDir); store.writeEnc('lot-' + TODAY + '.enc.json', lot, dataDir); }
  console.log(JSON.stringify({run, rapport}, null, 1));
  if (opt('print-lot', false)) console.log(JSON.stringify(lot.candidats.map(c => ({t: c.title.slice(0, 70), s: c.score, src: c.src, d: c.date, k: c.kind, dup: c.doublon})), null, 0));
})().catch(e => { console.error('ERREUR', e.message); process.exit(1); });
