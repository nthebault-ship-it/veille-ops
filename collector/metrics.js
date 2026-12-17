#!/usr/bin/env node
/* Tableau de bord technique compact (COLLECT_PASS requis). Chaque mesure indique période, dénominateur et source.
   Les gains (jetons, temps) ne se calculent que contre une référence réelle ; sinon « non mesurable ». */
const store = require('./lib/store'), fs = require('fs'), path = require('path');
const dir = process.argv[2] || store.DIR; const reg = store.readEnc('registre.enc.json', dir); if (!reg) { console.log('Aucun registre.'); process.exit(0); }
const S = Object.values(reg.sources), n = S.length, ok = S.filter(s => s.status === 'index consulté').length, part = S.filter(s => /^partiellement/.test(s.status)).length;
const motifs = {}; S.forEach(s => (s.blocked || []).forEach(b => motifs[b.kind] = (motifs[b.kind] || 0) + 1));
const last = reg.runs[reg.runs.length - 1] || {}, prev = reg.runs[reg.runs.length - 2];
console.log('Période du dernier passage :', last.date, '| périmètre :', n, 'sources testées (pilote, pas les 150 de décembre)');
console.log('Accès direct : lisibles', ok + '/' + n, '| partiels', part, '| non lisibles', n - ok - part, '| motifs (par adresse)', JSON.stringify(motifs));
console.log('Collecte : requêtes', last.stats && last.stats.requetes, '| pages lues', last.stats && last.stats.pages_lues, '| inchangées', last.stats && last.stats.inchangees, '| durée (s)', last.sec);
console.log('Qualité : candidats', last.candidats, '| doublons du catalogue évités', last.doublons, '| fiches sans preuve/image, erreurs factuelles, cas connus manqués : à mesurer à l\'édition (non mesurable ici)');
console.log('Consommation IA : jetons entrée/sortie, recherches Claude = NON DISPONIBLES dans le collecteur (il n\'en consomme aucun) ; coût supplémentaire : 0 € (aucune API payante)');
console.log('Gain : ' + (prev ? 'référence = passage précédent, pages relues ' + prev.stats.pages_lues + ' → ' + last.stats.pages_lues : 'non mesurable (pas de référence comparable)'));
try { const f = fs.readdirSync(dir).filter(x => /^lot-/.test(x)).sort().pop(); if (f) { const l = store.readEnc(f, dir); const bySrc = {}; l.candidats.forEach(c => bySrc[c.srcName] = (bySrc[c.srcName] || 0) + 1); console.log('Dernier lot', f, ':', l.candidats.length, 'pistes, file d\'attente', l.attente, '| par source', JSON.stringify(bySrc)); } } catch (e) {}
