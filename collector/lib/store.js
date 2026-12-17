/* Mémoire permanente du collecteur : chiffrée (AES-256-GCM, même procédé que les données du site) avec COLLECT_PASS,
   un mot de passe DIFFÉRENT de celui de l'équipe. Le collecteur ne reçoit jamais le mot de passe de l'équipe. */
const fs = require('fs'), path = require('path');
const {encrypt, decrypt} = require('../../crypt.js');
const DIR = path.join(__dirname, '..', '..', 'collector-data');
const pass = () => { const p = process.env.COLLECT_PASS || ''; if (!p) { console.error('COLLECT_PASS manquant (mot de passe du collecteur, différent de celui de l\'équipe).'); process.exit(2); } return p; };
function readEnc(name, dir = DIR) { const f = path.isAbsolute(name) ? name : path.join(dir, name); if (!fs.existsSync(f)) return null; try { return decrypt(JSON.parse(fs.readFileSync(f, 'utf8')), pass()); } catch (e) { throw new Error('Impossible de déchiffrer ' + name + ' (mot de passe incorrect ou fichier abîmé).'); } }
function writeEnc(name, obj, dir = DIR) { fs.mkdirSync(path.isAbsolute(name) ? path.dirname(name) : dir, {recursive: true}); const f = path.isAbsolute(name) ? name : path.join(dir, name), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(encrypt(obj, pass()))); fs.renameSync(tmp, f); }
module.exports = {readEnc, writeEnc, DIR};
