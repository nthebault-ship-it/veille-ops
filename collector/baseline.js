#!/usr/bin/env node
/* Empreintes du catalogue (étape de publication, avec le mot de passe de l'équipe).
   node collector/baseline.js save  <fichier.json>   → écrit les empreintes (id → sha256 de la fiche) + images ; à garder HORS du dépôt
   node collector/baseline.js check <fichier.json>   → vérifie qu'aucune fiche ancienne n'a disparu ni changé, et que les images existent encore
   Fonctionne sur un dossier de travail : DATA_DIR=/chemin (défaut : dépôt). */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const {decrypt, fromFile} = require('../crypt.js');
const root = process.env.DATA_DIR || path.join(__dirname, '..');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const stable = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => (a[x] = v[x], a), {}) : v);
const D = decrypt(fromFile(fs.readFileSync(path.join(root, 'ops-data.enc.js'), 'utf8')), process.env.VEILLE_PASS);
const snap = {date: new Date().toISOString().slice(0, 10), ops: {}, radar: (D.radar || []).length, editions: (D.editions || []).length, images: {}};
D.ops.forEach(o => { snap.ops[o.id] = sha(stable(o)); });
const imgDir = path.join(root, 'img'); if (fs.existsSync(imgDir)) fs.readdirSync(imgDir).forEach(f => { snap.images[f] = sha(fs.readFileSync(path.join(imgDir, f))).slice(0, 16); });
const [cmd, file] = process.argv.slice(2);
if (cmd === 'save') { fs.writeFileSync(file, JSON.stringify(snap)); console.log('Référence écrite :', Object.keys(snap.ops).length, 'fiches,', Object.keys(snap.images).length, 'images,', snap.radar, 'entrées radar.'); }
else if (cmd === 'check') {
  const ref = JSON.parse(fs.readFileSync(file, 'utf8')), pb = [];
  for (const id in ref.ops) { if (!(id in snap.ops)) pb.push('fiche disparue : ' + id); else if (snap.ops[id] !== ref.ops[id]) pb.push('fiche modifiée : ' + id); }
  for (const f in ref.images) { if (!(f in snap.images)) pb.push('image disparue : ' + f); else if (snap.images[f] !== ref.images[f]) pb.push('image modifiée : ' + f); }
  if (snap.radar < ref.radar) pb.push('radar réduit : ' + ref.radar + ' → ' + snap.radar);
  if (pb.length) { console.error('ÉCART avec la référence :\n- ' + pb.slice(0, 20).join('\n- ')); process.exit(1); }
  console.log('OK : les ' + Object.keys(ref.ops).length + ' fiches et ' + Object.keys(ref.images).length + ' images de référence sont intactes (' + (Object.keys(snap.ops).length - Object.keys(ref.ops).length) + ' fiche(s) ajoutée(s), radar ' + ref.radar + ' → ' + snap.radar + ').');
} else { console.error('usage : baseline.js save|check fichier.json'); process.exit(2); }
