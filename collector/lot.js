#!/usr/bin/env node
/* Affiche le dernier lot du collecteur de façon compacte pour la session mensuelle. COLLECT_PASS requis.
   node collector/lot.js [--limit 60] */
const fs = require('fs'), store = require('./lib/store');
const di = process.argv.indexOf('--data'), DIR = di > 0 ? process.argv[di + 1] : store.DIR;
const f = fs.readdirSync(DIR).filter(x => /^lot-.*\.enc\.json$/.test(x)).sort().pop();
if (!f) { console.log('AUCUN LOT'); process.exit(0); }
const lim = +(process.argv[process.argv.indexOf('--limit') + 1]) || 60, l = store.readEnc(f, DIR);
console.log('Lot', f, '| fenêtre', l.fenetreJours, 'jours |', l.candidats.length, 'pistes | file d\'attente', l.attente, '| doublons du catalogue écartés', l.doublons.length);
l.candidats.slice(0, lim).forEach((c, i) => {
  console.log(`\n#${i + 1} [${c.score}] ${c.srcName} (${c.pays}) ${c.groupe === 'A' ? '[CONCURRENT DIRECT] ' : ''}${c.reserve ? '[réserve exploration] ' : ''}${c.kind === 'indice' ? '[RÉSUMÉ SEUL, page non lue] ' : ''}${c.kind === 'modifiee' ? '[page modifiée] ' : ''}`);
  console.log('  ' + c.title + (c.date ? ' · ' + c.date : '') + (c.doublon ? ' · DÉJÀ AU CATALOGUE/RADAR: ' + c.doublon : ''));
  console.log('  ' + c.url);
  c.preuves.slice(0, 2).forEach(p => console.log('  « ' + p + ' »'));
  if (!c.preuves.length) console.log('  ' + c.extrait.slice(0, 260));
  if (c.image) console.log('  image : ' + c.image);
});
