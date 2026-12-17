#!/usr/bin/env node
/* Étape de PUBLICATION (pas le collecteur) : extrait du catalogue chiffré la liste des adresses et titres déjà connus
   (fiches + radar), puis l'écrit chiffrée avec COLLECT_PASS. Le collecteur lit ce fichier sans jamais voir le mot de passe de l'équipe.
   Usage : VEILLE_PASS=… COLLECT_PASS=… node collector/known.js [sortie.enc.json] */
const fs = require('fs'), path = require('path');
const {decrypt, fromFile} = require('../crypt.js'), store = require('./lib/store'), X = require('./lib/extract');
const out = process.argv[2] || 'known.enc.json';
const D = decrypt(fromFile(fs.readFileSync(path.join(__dirname, '..', 'ops-data.enc.js'), 'utf8')), process.env.VEILLE_PASS);
const urls = {}, titles = {};
const put = (u, id, kind) => { if (u && /^https?:/.test(u)) urls[X.canonical(u)] = {id, kind}; };
D.ops.forEach(o => { (o.sources || []).forEach(s => put(s.url, o.id, 'fiche')); titles[X.norm(o.title)] = {id: o.id, kind: 'fiche'}; });
(D.radar || []).forEach((r, i) => { put(r.url, 'radar-' + i, r.type); if (r.title) titles[X.norm(r.title)] = {id: 'radar-' + i, kind: r.type}; });
store.writeEnc(out, {built: new Date().toISOString().slice(0, 10), nOps: D.ops.length, nRadar: (D.radar || []).length, urls, titles});
console.log('Mémoire des cas connus écrite :', Object.keys(urls).length, 'adresses,', Object.keys(titles).length, 'titres (chiffré).');
