#!/usr/bin/env node
/* Veille OPS — ajoute une édition mensuelle à ops-data.enc.js SANS jamais rien supprimer.
   Les données sont chiffrées : le mot de passe de l'équipe doit être dans la variable VEILLE_PASS.
   Usage :  VEILLE_PASS='…' node merge.js edition-AAAA-MM.json   (valide, fusionne, puis efface le fichier d'édition en clair)
            VEILLE_PASS='…' node merge.js --check                 (valide seulement les données)
            VEILLE_PASS='…' node merge.js --export donnees.plain.json   (copie lisible, à ne jamais committer)
            VEILLE_PASS='…' node merge.js --import donnees.plain.json   (remplace les données après validation)
            VEILLE_PASS='…' node merge.js --images                (copie les images des articles dans img/ : elles ne casseront plus)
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
  if (typeof o.oneLine === 'string' && (nb(o.oneLine) < 1 || nb(o.oneLine) > 2 || o.oneLine.length > 380)) err(`${w}: oneLine = 1 à 2 phrases courtes (380 caractères max)`);
  if (typeof o.concept === 'string' && (nb(o.concept) < 2 || nb(o.concept) > 6)) err(`${w}: concept = 2 à 6 phrases courtes`);
  if (!Array.isArray(o.scores) || o.scores.length !== 5 || o.scores.some(n => !Number.isFinite(n) || n < 0 || n > 10)) err(`${w}: scores = 5 notes entre 0 et 10`);
  if (!Array.isArray(o.sources) || !o.sources.length || o.sources.some(s => !s || !s.label || !url(s.url))) err(`${w}: au moins une source {label,url} valide`);
  if (!Array.isArray(o.facts) || !o.facts.length) err(`${w}: facts manquants`);
  if (!Array.isArray(o.steps)) err(`${w}: steps doit être une liste`);
  if (!Array.isArray(o.results)) err(`${w}: results doit être une liste ([] si aucun chiffre)`);
  if (!Array.isArray(o.insights)) err(`${w}: insights doit être une liste`);
  if (!Array.isArray(o.concepts) || o.concepts.length !== 3) err(`${w}: concepts = exactement 3 pistes`);
  if (o.video && !/^https:\/\/(www\.youtube\.com\/watch\?v=[\w-]{11}|vimeo\.com\/\d+(\/\w+)?)$/.test(o.video)) err(`${w}: video = https://www.youtube.com/watch?v=… ou https://vimeo.com/… (ou rien)`);
  if (!['brand', 'format'].includes(o.kind)) err(`${w}: kind = "brand" (brand content dans un programme) ou "format" (format publicitaire sur une app de streaming)`);
  if (!['regie', 'inspiration'].includes(o.scope)) err(`${w}: scope = "regie" ou "inspiration"`);
  if (!Array.isArray(o.categories)) err(`${w}: categories doit être une liste`);
  if (o.imageSrc !== undefined && o.imageSrc !== '' && !url(o.imageSrc)) err(`${w}: imageSrc doit être une URL http(s) d'image, ou vide`);
  if (o.gallery !== undefined && (!Array.isArray(o.gallery) || o.gallery.length > 6 || o.gallery.some(g => !g || !url(g.src) || (g.cap !== undefined && (typeof g.cap !== 'string' || g.cap.length > 120))))) err(`${w}: gallery = 0 à 6 photos de l'opération {src: URL http(s) d'image, cap: légende de 120 caractères max}, jamais le logo seul ni une image d'un autre programme`);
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
// ---- copie des images des articles dans img/ (le « copier-coller ») ----
// Chaque imageSrc externe est téléchargée, réduite (1280 px de large, JPEG) si Python + Pillow sont là,
// enregistrée dans img/ sous un nom neutre, et imageSrc pointe ensuite vers la copie (GitHub Pages).
if (process.argv[2] === '--images') {
  const crypto = require('crypto'), path = require('path'), {spawnSync} = require('child_process');
  const BASE = 'https://nthebault-ship-it.github.io/veille-ops/img/';
  const PY = "import sys,io\nfrom PIL import Image\nim=Image.open(io.BytesIO(sys.stdin.buffer.read()))\nim=im.convert('RGB')\nfrom PIL import ImageChops\nfor c in ((0,0,0),(255,255,255)):\n    d=ImageChops.difference(im,Image.new('RGB',im.size,c)).convert('L').point(lambda p:255 if p>18 else 0); bb=d.getbbox()\n    if bb and (bb[2]-bb[0])*(bb[3]-bb[1])<0.85*im.width*im.height and (bb[2]-bb[0])>200 and (bb[3]-bb[1])>120: im=im.crop(bb); break\nif im.width>1280: im=im.resize((1280,round(im.height*1280/im.width)))\nb=io.BytesIO(); im.save(b,'JPEG',quality=82,optimize=True); sys.stdout.buffer.write(b.getvalue())";
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
  fs.mkdirSync('img', {recursive: true});
  (async () => {
    let done = 0, kept = 0; const fails = [];
    const copyImg = async (id, u) => {
      const r = await fetch(u, {headers: {'User-Agent': UA, 'Accept': 'image/*,*/*'}, redirect: 'follow'});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 2000 || buf.length > 15e6) throw new Error('taille ' + buf.length);
      const head = buf.subarray(0, 12).toString('hex');
      const isImg = /^ffd8ff|^89504e47|^52494646|^47494638/.test(head);
      if (!isImg) throw new Error('pas une image');
      let ext = head.startsWith('89504e47') ? '.png' : head.startsWith('52494646') ? '.webp' : head.startsWith('47494638') ? '.gif' : '.jpg';
      const py = spawnSync('python3', ['-c', PY], {input: buf, maxBuffer: 50e6});
      if (py.status === 0 && py.stdout && py.stdout.length > 1000) { buf = py.stdout; ext = '.jpg'; }
      const name = crypto.createHash('sha1').update(id + '|' + u).digest('hex').slice(0, 16) + ext;
      fs.writeFileSync(path.join('img', name), buf);
      return BASE + name;
    };
    for (const o of D.ops) {
      const u = o.imageSrc || '';
      if (url(u) && !u.startsWith(BASE)) {
        try { const n = await copyImg(o.id, u); o.imageOrig = u; o.imageSrc = n; done++; } catch (e) { fails.push(`${o.id} (${e.message})`); }
      } else if (u.startsWith(BASE)) kept++;
      // photos de l'opération (galerie) : même copie dans img/
      for (const g of (Array.isArray(o.gallery) ? o.gallery : [])) {
        const gu = g && g.src || '';
        if (!url(gu)) continue;
        if (gu.startsWith(BASE)) { kept++; continue; }
        try { const n = await copyImg(o.id, gu); g.orig = gu; g.src = n; done++; } catch (e) { fails.push(`${o.id} galerie (${e.message})`); }
      }
    }
    save(D);
    console.log(`OK : ${done} image(s) copiée(s) dans img/, ${kept} déjà copiée(s).` + (fails.length ? `\nÉchecs (l'image d'origine reste en lien) : ${fails.join(', ')}` : ''));
    process.exit(0);
  })();
}
if (process.argv[2] === '--images') return;
// ---- audit des images : liste les opérations sans image ou avec une image trop petite / mal cadrée ----
if (process.argv[2] === '--audit-images') {
  // par défaut : seulement les OPS de la dernière édition (les anciennes ne sont pas retraitées) ; --all pour tout contrôler
  const {spawnSync} = require('child_process'), path = require('path');
  const BASE = 'https://nthebault-ship-it.github.io/veille-ops/img/';
  const ALL = process.argv.includes('--all'), last = D.ops.map(o => o.edition || '').sort().pop();
  let bad = 0, small = 0;
  for (const o of D.ops) {
    if (!ALL && o.edition !== last) continue;
    const u = o.imageSrc || '';
    if (!u) { console.log(`SANS IMAGE : ${o.id}`); bad++; continue; }
    if (u.startsWith(BASE)) {
      const f = path.join('img', u.slice(BASE.length));
      if (!fs.existsSync(f)) { console.log(`FICHIER MANQUANT : ${o.id} (${f})`); bad++; continue; }
      const py = spawnSync('python3', ['-c', "import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]); print(im.width, im.height)", f]);
      const [w, h] = String(py.stdout || '').trim().split(' ').map(Number);
      if (w && (w < 800 || h < 400 || w / h < 1.2)) { console.log(`IMAGE FAIBLE (${w}x${h}) : ${o.id}`); bad++; }
      else if (w && w < 1600) { console.log(`IMAGE PETITE (${w}x${h}, sous 1600 px de large, nette sur écran mais floue en PPT) : ${o.id}`); small++; }
    }
  }
  console.log(bad ? `${bad} image(s) faible(s) ou manquante(s) à remplacer.` : 'OK : toutes les images sont présentes et utilisables.');
  if (small) console.log(`${small} image(s) petite(s) : cherche une version plus grande (2 ou 3 essais maximum chacune), sinon garde-la et signale-la dans le compte rendu.`);
  process.exit(0);
}
   // la copie des images tourne seule (le reste du script n'est pas exécuté)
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
const sameEd = D.editions.some(e => e.date === (E.edition || {}).date); // même date : les nouvelles OPS rejoignent l'édition existante du mois (pas de doublon d'édition)
const hasRadar = Array.isArray(E.radar) && E.radar.length;
if (!Array.isArray(E.ops) || (!E.ops.length && !hasRadar)) err('ops: au moins une opération (ou au moins une entrée "radar")');
const RADAR_T = ['ecartee', 'piste', 'payant'];
(E.radar || []).forEach((r, i) => {
  const w = `radar ${i + 1}`;
  if (!r || typeof r.title !== 'string' || r.title.trim().length < 4) err(`${w}: title (marque × programme ou nom de l'opération) exigé`);
  if (!r || !url(r.url)) err(`${w}: url (lien http(s) de la source) exigé`);
  if (!r || typeof r.reason !== 'string' || r.reason.trim().length < 20) err(`${w}: reason = une phrase (20 caractères min.) qui explique pourquoi elle n'est pas publiée`);
  if (!r || !RADAR_T.includes(r.type)) err(`${w}: type = "ecartee" (ne joue pas avec un programme ou pas une OPS), "piste" (dispositif impossible à décrire) ou "payant" (article payant, rien de lisible au-delà du titre)`);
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
if (!sameEd) D.editions.unshift(E.edition); D.updated = E.edition.date; D.ops.push(...added);
if (hasRadar) D.radar = (Array.isArray(D.radar) ? D.radar : []).concat(E.radar.map(r => ({edition: E.edition.date, type: r.type, title: r.title.trim(), url: r.url, reason: r.reason.trim(), country: r.country || '', regie: r.regie || ''})));
if ((E.trends || []).length) D.trends = (D.trends || []).concat(E.trends);
if (D.ops.length < before) { console.error('Sécurité : des opérations auraient disparu. Abandon.'); process.exit(1); }
save(D);
const chk = reload(); if (chk.ops.length !== before + added.length) { console.error('Relecture incohérente'); process.exit(1); }
try { fs.unlinkSync(file); } catch (e) {}   // le fichier d'édition en clair ne doit jamais être publié
console.log(`OK : +${added.length} opération(s) (${skipped.length} doublon(s) ignoré(s)), total ${D.ops.length}.`);
if (skipped.length) console.log('Doublons ignorés : ' + skipped.join(', '));
