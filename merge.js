#!/usr/bin/env node
/* Veille OPS — ajoute une édition mensuelle à ops-data.enc.js SANS jamais rien supprimer.
   Les données sont chiffrées : le mot de passe de l'équipe doit être dans la variable VEILLE_PASS.
   Usage :  VEILLE_PASS='…' node merge.js edition-AAAA-MM.json   (valide, fusionne, puis efface le fichier d'édition en clair)
            VEILLE_PASS='…' node merge.js --check                 (valide seulement les données)
            VEILLE_PASS='…' node merge.js --export donnees.plain.json   (copie lisible, à ne jamais committer)
            VEILLE_PASS='…' node merge.js --import donnees.plain.json   (remplace les données après validation)
   Format du fichier d'édition : voir example-edition.json */
const fs = require('fs');
const {encrypt, decrypt, toFile, fromFile} = require('./crypt.js');
const FILE = 'ops-data.enc.js';
const PASS = process.env.VEILLE_PASS || '';
if (!PASS) { console.error('Mot de passe manquant : lance la commande avec VEILLE_PASS=\'…\''); process.exit(1); }
let D;
try { D = decrypt(fromFile(fs.readFileSync(FILE, 'utf8')), PASS); }
catch (e) { console.error('Impossible de déchiffrer ' + FILE + ' : mot de passe incorrect ou fichier abîmé.'); process.exit(1); }
const save = data => fs.writeFileSync(FILE, toFile(encrypt(data, PASS)));
const reload = () => decrypt(fromFile(fs.readFileSync(FILE, 'utf8')), PASS);
const errors = [];
const err = m => errors.push(m);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const slug = s => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s || '');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const url = u => /^https?:\/\/\S+$/i.test(u || '');

let SECTORS = [], OBJECTIVES = [], MECHANICS = [], TRENDS = [], TARGETS = [];
function checkOp(o, chapterKeys, where) {
  const w = `${where} ${o.id || '?'}`;
  if (!slug(o.id)) err(`${w}: id invalide (minuscules, chiffres, tirets)`);
  if (!chapterKeys.includes(o.chapter)) err(`${w}: chapitre inconnu "${o.chapter}"`);
  if (!isDate(o.edition)) err(`${w}: edition doit être une date AAAA-MM-JJ`);
  for (const k of ['label', 'title', 'oneLine', 'concept', 'pitch', 'why', 'forTF1', 'adaptations', 'confidence']) if (!o[k] || typeof o[k] !== 'string') err(`${w}: champ "${k}" manquant`);
  const ABBR = /\b(janv|févr|fév|avr|juil|sept|oct|nov|déc|env|cf|etc|M|Mme|St|vs|n°)\.(?=\s)/gi;
  const nb = s => (String(s).replace(ABBR, '$1').match(/[.!?](\s|$)/g) || []).length;
  if (typeof o.oneLine === 'string' && (nb(o.oneLine) !== 1 || o.oneLine.length > 300)) err(`${w}: oneLine = UNE seule phrase claire (300 caractères max)`);
  if (typeof o.concept === 'string' && (nb(o.concept) < 2 || nb(o.concept) > 3)) err(`${w}: concept = 2 à 3 phrases`);
  if (!Array.isArray(o.scores) || o.scores.length !== 5 || o.scores.some(n => !Number.isFinite(n) || n < 0 || n > 10)) err(`${w}: scores = 5 notes entre 0 et 10`);
  if (!Array.isArray(o.sources) || !o.sources.length || o.sources.some(s => !s || !s.label || !url(s.url))) err(`${w}: au moins une source {label,url} valide`);
  if (!Array.isArray(o.facts) || !o.facts.length) err(`${w}: facts manquants`);
  if (!Array.isArray(o.steps)) err(`${w}: steps doit être une liste`);
  if (!Array.isArray(o.results)) err(`${w}: results doit être une liste ([] si aucun chiffre)`);
  if (!Array.isArray(o.insights)) err(`${w}: insights doit être une liste`);
  if (!Array.isArray(o.concepts) || o.concepts.length !== 3) err(`${w}: concepts = exactement 3 pistes`);
  if (!['regie', 'inspiration'].includes(o.scope)) err(`${w}: scope = "regie" ou "inspiration"`);
  if (!Array.isArray(o.categories)) err(`${w}: categories doit être une liste`);
  if (o.imageSrc !== undefined && o.imageSrc !== '' && !url(o.imageSrc)) err(`${w}: imageSrc doit être une URL http(s) d'image, ou vide`);
  if (!['Élevé', 'Moyen', 'Faible'].includes(o.confidence)) err(`${w}: confidence = « Élevé », « Moyen » ou « Faible »`);
  if (o.confidence === 'Faible' && (typeof o.doubt !== 'string' || o.doubt.trim().length < 30)) err(`${w}: confiance « Faible » : remplis "doubt" (une phrase d'au moins 30 caractères qui dit précisément ce qui reste à confirmer et pourquoi)`);
  if (o.confidence !== 'Faible' && /(à|a) v(é|e)rifier|lecture partielle|(à|a) confirmer|non confirm/i.test([o.oneLine, o.concept, o.pitch].concat(o.facts || []).join(' '))) err(`${w}: le texte contient « à vérifier » / « à confirmer » : passe la fiche en confiance « Faible » et explique le doute dans "doubt" au lieu de l'écrire dans le texte`);
  if (!Array.isArray(o.mechanics) || !o.mechanics.length || o.mechanics.length > 3 || o.mechanics.some(x => !MECHANICS.includes(x))) err(`${w}: mechanics = 1 à 3 mécaniques prises dans la liste : ${MECHANICS.join(' / ')}`);
  if (!TRENDS.includes(o.trend)) err(`${w}: trend = une tendance existante (${TRENDS.join(', ')}) ou une nouvelle tendance déclarée dans "trends" de l'édition`);
  if (!o.trendWhy || typeof o.trendWhy !== 'string' || o.trendWhy.length < 30) err(`${w}: trendWhy = une phrase qui explique pourquoi l'opération entre évidemment dans cette tendance`);
  if (!o.tag2 || typeof o.tag2 !== 'string' || o.tag2.trim().split(/\s+/).length > 3 || o.tag2.length > 26) err(`${w}: tag2 = titre en 2 mots (3 au maximum), en capitales, au-dessus de l'image (ex. « SILENT BREAK »)`);
  if (!o.hook || typeof o.hook !== 'string' || o.hook.length > 90) err(`${w}: hook = sous-titre accrocheur (90 caractères max) qui raconte l'histoire du dispositif`);
  if (!o.mediaRole || typeof o.mediaRole !== 'string' || o.mediaRole.length < 40) err(`${w}: mediaRole = 1 à 2 phrases sur le rôle du média, du contenu, du talent, de la techno ou de la plateforme dans l'idée`);
  if (!Array.isArray(o.targetSectors) || !o.targetSectors.length || o.targetSectors.length > 5 || o.targetSectors.some(x => !TARGETS.includes(x))) err(`${w}: targetSectors = 1 à 5 secteurs d'annonceurs TF1 PUB qui pourraient s'en inspirer, pris dans la liste : ${TARGETS.join(' / ')}`);
  if (!o.regie || typeof o.regie !== 'string') err(`${w}: champ "regie" manquant (nom court de la régie ou de la plateforme, ex. « Channel 4 », « M6 Unlimited »)`);
  if (!Array.isArray(o.objectives) || !o.objectives.length || o.objectives.length > 3 || o.objectives.some(x => !OBJECTIVES.includes(x))) err(`${w}: objectives = 1 à 3 objectifs pris dans la liste : ${OBJECTIVES.join(' / ')}`);
  if (!o.country || typeof o.country !== 'string') err(`${w}: champ "country" manquant (pays en français, ou "International" pour une plateforme mondiale)`);
  if (!Array.isArray(o.sectors) || !o.sectors.length || o.sectors.length > 4 || o.sectors.some(x => !SECTORS.includes(x))) err(`${w}: sectors = 1 à 4 secteurs pris dans la liste "sectors" de ops-data.js : ${SECTORS.join(' / ')}`);
}
function checkTrend(t, where) {
  const w = `${where} ${t && t.key || '?'}`;
  if (!t || !slug(t.key)) { err(`${w}: key invalide`); return; }
  for (const k of ['name', 'def', 'question']) if (!t[k] || typeof t[k] !== 'string') err(`${w}: champ "${k}" manquant`);
  if (!Array.isArray(t.insights) || !t.insights.length || t.insights.length > 2 || t.insights.some(i => !i || !i.n || !i.l || !i.src || /compl(é|e)ter/i.test(i.src))) err(`${w}: insights = 1 ou 2 chiffres média/conso {n, l, src} avec leur source réelle`);
  if (!Array.isArray(t.opportunities) || t.opportunities.length !== 3 || t.opportunities.some(x => !x || !x.t || !x.d)) err(`${w}: opportunities = exactement 3 opportunités créatives TF1 PUB {t, d}`);
}
function checkRetain(key, r, ids) {
  if (!r || !r.summary || !Array.isArray(r.points) || r.points.length !== 3) { err(`retain ${key}: summary + 3 points exigés`); return; }
  r.points.forEach((p, i) => {
    if (!p.t || !p.d) err(`retain ${key} point ${i + 1}: t et d exigés`);
    if (p.ops && (!Array.isArray(p.ops) || p.ops.some(id => !ids.has(id)))) err(`retain ${key} point ${i + 1}: ops doit référencer des id existants`);
  });
}
function checkAll(data) {
  TRENDS = (data.trends || []).map(t => t.key); TARGETS = data.targetSectors || [];
  SECTORS = data.sectors || []; OBJECTIVES = data.objectives || []; MECHANICS = data.mechanics || [];
  const keys = data.chapters.map(c => c.key), seen = new Set();
  data.ops.forEach(o => { if (seen.has(o.id)) err(`id en double : ${o.id}`); seen.add(o.id); checkOp(o, keys, 'op'); });
  data.chapters.forEach(c => c.retain && checkRetain(c.key, c.retain, seen));
}

const fail = () => { console.error('ERREURS — rien n\'a été modifié :\n- ' + errors.join('\n- ')); process.exit(1); };
if (process.argv[2] === '--export') {
  const out = process.argv[3]; if (!out || !/\.plain\.json$/.test(out)) { console.error('Usage : --export fichier.plain.json'); process.exit(1); }
  fs.writeFileSync(out, JSON.stringify(D, null, 2)); console.log(`OK : ${D.ops.length} opérations écrites en clair dans ${out} (ne jamais le committer).`); process.exit(0);
}
if (process.argv[2] === '--import') {
  const N = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  checkAll(N); if (errors.length) fail();
  if (N.ops.length < D.ops.length && !process.argv.includes('--force')) { console.error(`Sécurité : ${D.ops.length - N.ops.length} opération(s) disparaîtrai(en)t. Ajoute --force si c'est voulu.`); process.exit(1); }
  save(N); console.log(`OK : données remplacées (${N.ops.length} opérations).`); process.exit(0);
}
if (process.argv[2] === '--check') {
  checkAll(D);
  if (errors.length) { console.error('ERREURS :\n- ' + errors.join('\n- ')); process.exit(1); }
  console.log(`OK : ${D.ops.length} opérations, ${D.editions.length} édition(s).`); process.exit(0);
}

const file = process.argv[2];
if (!file) { console.error('Usage : node merge.js edition-AAAA-MM.json'); process.exit(1); }
const E = JSON.parse(fs.readFileSync(file, 'utf8'));
const before = D.ops.length, keys = D.chapters.map(c => c.key);
if (!E.edition || !isDate(E.edition.date) || !E.edition.title || !E.edition.note) err('edition: {date, title, note} exigés');
if (D.editions.some(e => e.date === (E.edition || {}).date)) err('une édition existe déjà à cette date');
const hasRadar = Array.isArray(E.radar) && E.radar.length;
if (!Array.isArray(E.ops) || (!E.ops.length && !hasRadar)) err('ops: au moins une opération (ou au moins une entrée "radar")');
const RADAR_T = ['ecartee', 'piste'];
(E.radar || []).forEach((r, i) => {
  const w = `radar ${i + 1}`;
  if (!r || typeof r.title !== 'string' || r.title.trim().length < 4) err(`${w}: title (marque × programme ou nom de l'opération) exigé`);
  if (!r || !url(r.url)) err(`${w}: url (lien http(s) de la source) exigé`);
  if (!r || typeof r.reason !== 'string' || r.reason.trim().length < 20) err(`${w}: reason = une phrase (20 caractères min.) qui explique pourquoi elle n'est pas publiée`);
  if (!r || !RADAR_T.includes(r.type)) err(`${w}: type = "ecartee" (ne joue pas avec un programme ou pas une OPS) ou "piste" (dispositif impossible à décrire)`);
  if (r && r.country !== undefined && typeof r.country !== 'string') err(`${w}: country doit être un texte`);
});
const existingIds = new Set(D.ops.map(o => o.id)), existingTitles = new Set(D.ops.map(o => norm(o.title)));
const added = [], skipped = [];
TRENDS = (D.trends || []).map(t => t.key); TARGETS = D.targetSectors || [];
for (const t of (E.trends || [])) { if (TRENDS.includes(t.key)) { err(`tendance ${t.key} : existe déjà (pour mettre à jour ses opportunités, utilise "trendUpdates")`); continue; } checkTrend(t, 'nouvelle tendance'); t.isNew = true; TRENDS.push(t.key); }
SECTORS = D.sectors || []; OBJECTIVES = D.objectives || []; MECHANICS = D.mechanics || [];
for (const o of (E.ops || [])) {
  o.image = '';                    // pas d'image sur les nouveautés : l'équipe les ajoute en mode édition
  o.edition = E.edition && E.edition.date;
  if (existingIds.has(o.id) || existingTitles.has(norm(o.title))) { skipped.push(o.id || o.title); continue; }
  checkOp(o, keys, 'nouvelle op'); added.push(o); existingIds.add(o.id); existingTitles.add(norm(o.title));
}
const all = new Set([...D.ops.map(o => o.id), ...added.map(o => o.id)]);
for (const [k, v] of Object.entries(E.trendUpdates || {})) {
  const t = (D.trends || []).find(x => x.key === k); if (!t) { err(`trendUpdates : tendance inconnue ${k}`); continue; }
  if (!v.opportunities && !v.insights) err(`trendUpdates ${k} : donne "opportunities" et/ou "insights"`);
  if (v.opportunities) { if (!Array.isArray(v.opportunities) || v.opportunities.length !== 3 || v.opportunities.some(x => !x || !x.t || !x.d)) err(`trendUpdates ${k} : opportunities = exactement 3 {t, d}`); else t.opportunities = v.opportunities; }
  if (v.insights) { if (!Array.isArray(v.insights) || !v.insights.length || v.insights.length > 2 || v.insights.some(x => !x || !x.n || !x.l || !x.src || x.src.length < 8 || /non précisée|à compléter/i.test(x.src))) err(`trendUpdates ${k} : insights = 1 ou 2 {n, l, src} avec une vraie source (étude, institut, année)`); else t.insights = v.insights; }
}
for (const [k, v] of Object.entries(E.chapters || {})) {
  const c = D.chapters.find(c => c.key === k); if (!c) { err(`chapitre inconnu: ${k}`); continue; }
  if (v.retain) { checkRetain(k, v.retain, all); c.retain = v.retain; }
  if (v.question) c.question = v.question;
}
if (!added.length && !hasRadar) err('aucune nouvelle opération à ajouter (toutes en doublon ?)');
if (errors.length) { console.error('ERREURS — rien n\'a été modifié :\n- ' + errors.join('\n- ')); process.exit(1); }
D.editions.unshift(E.edition); D.updated = E.edition.date; D.ops.push(...added);
if (hasRadar) D.radar = (Array.isArray(D.radar) ? D.radar : []).concat(E.radar.map(r => ({edition: E.edition.date, type: r.type, title: r.title.trim(), url: r.url, reason: r.reason.trim(), country: r.country || '', regie: r.regie || ''})));
if ((E.trends || []).length) D.trends = (D.trends || []).concat(E.trends);
if (D.ops.length < before) { console.error('Sécurité : des opérations auraient disparu. Abandon.'); process.exit(1); }
save(D);
const chk = reload(); if (chk.ops.length !== before + added.length) { console.error('Relecture incohérente'); process.exit(1); }
try { fs.unlinkSync(file); } catch (e) {}   // le fichier d'édition en clair ne doit jamais être publié
console.log(`OK : +${added.length} opération(s) (${skipped.length} doublon(s) ignoré(s)), total ${D.ops.length}.`);
if (skipped.length) console.log('Doublons ignorés : ' + skipped.join(', '));
