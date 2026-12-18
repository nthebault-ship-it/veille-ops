/* Repérage des indices de « marque qui joue avec les codes d'un programme ». Le score ORDONNE les pistes, il ne rejette jamais :
   un texte sans mot-clé reste en file d'attente et la réserve d'exploration en reprend une part (cas atypiques, autres langues). */
const {norm} = require('./extract');
const MECH = ['reprend les codes', 'reprennent les codes', 'codes de l', 'dispositif sur mesure', 'sur mesure', 'spot contextualise', 'operation speciale', 'operations speciales', 'integration', 'brand integration', 'brand partnership', 'branded content', 'brand entertainment', 'in show', 'format partnership', 'bespoke', 'ident', 'sponsor', 'partenariat', 'partnership', 'collaboration', 'detourne', 'parodie', 'sketch', 'cree avec', 'co creation', 'cocreation', 'activation', 'sonderwerbeform', 'markenintegration', 'sonderformat', 'accion especial', 'integracion de marca', 'contenido de marca', 'acao de merchandising', 'acao de marca', 'conteudo de marca', 'azione speciale', 'integrazione', 'speciale', 'microdrama', 'micro drama', 'creator', 'createur', 'youtubeur', 'influenceur', 'challenge'];
const PROG = ['emission', 'serie', 'jeu', 'quiz', 'saison', 'episode', 'show', 'season', 'reality', 'telerealite', 'film', 'franchise', 'sendung', 'staffel', 'folge', 'programa', 'temporada', 'programma', 'stagione', 'programma tv', 'presentateur', 'jury', 'candidat', 'contestant', 'host', 'finale', 'coupe du monde', 'world cup', 'prime time', 'primetime'];
const STRONG = ['reprend les codes', 'reprennent les codes', 'dispositif sur mesure', 'spot contextualise', 'operation speciale', 'in show', 'brand integration', 'format partnership', 'sonderwerbeform', 'markenintegration', 'accion especial', 'acao de merchandising', 'detourne', 'parodie'];
const NOISE = ['offre commerciale', 'rate card', 'upfront', 'recrutement', 'nomination', 'nomme', 'resultats trimestriels', 'chiffre d affaires', 'audiences', 'audience', 'pre access', 'job offer', 'quarterly results', 'appoints', 'appointed', 'palmares', 'grand prix', 'reorganise', 'matinale', 'economies', 'millions d euros', 'tva', 'direction marketing', 'rejoint', 'promu', 'candidature', 'plan social', 'licenciement', 'budget media', 'compet', 'automatise', 'interview'];
/* le titre dit presque toujours de quoi l'article parle : un mot de « actualité du métier » dans le titre pèse plus que dans le corps */
const TITLE_NOISE = ['audiences', 'audience', 'nomination', 'nomme', 'rejoint', 'promu', 'palmares', 'grand prix', 'reorganise', 'matinale', 'economies', 'tva', 'direction marketing', 'candidature', 'budget media', 'interview', 'resultats', 'plan social'];
/* le titre annonce un duo marque + média / programme */
const TITLE_DEAL = ['partners with', 'partnership', 'partenariat', 's associe', 'signe avec', 'lance avec', 'en partenariat', 'x ', 'meets', 'takes over', 'prend le controle', 'sponsor', 'sonderwerbeform', 'best case', 'case study', 'cas client', 'campagne', 'campaign', 'ident', 'parodie', 'detourne'];
const count = (hay, terms) => terms.reduce((n, t) => n + (hay.includes(' ' + t) ? 1 : 0), 0);
function sentences(text) { return String(text).replace(/\s+/g, ' ').split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ0-9«"“])/).map(s => s.trim()).filter(s => s.length > 25 && s.length < 600); }
function score(title, text, meta = {}) {
  const hay = ' ' + norm(title + ' ' + text.slice(0, 9000)) + ' ';
  const m = count(hay, MECH), p = count(hay, PROG), s = count(hay, STRONG), n = count(hay, NOISE);
  const cross = /\s[×x]\s/.test(' ' + title + ' ') ? 1 : 0;           // « Marque × Programme »
  // pages « vitrine » (offres, marques, contact, recrutement…) : jamais une OPS ; pages « cas / réalisation / campagne » : plus probable
  const u = String(meta.url || '').toLowerCase(), vitrine = /\/(nos-offres|offres|solutions|nos-marques|marques|contact|a-propos|about|careers|carrieres|jobs|team|equipe|cgv|mentions|privacy|legal|faq|rate-?card)(\/|$|-)/.test(u) || /^(nos |our |unsere )?(offres|marques|solutions|brands|offers)\b/i.test(String(title).trim()) || /nos offres|nos marques/i.test(title), cas = /\/(case|cas-|realisation|operation|campagne|campaign|best-case|work|story|stories|projects?)(\/|$|-|s\/)/.test(u) || /best case|case study|cas client|étude de cas/i.test(title);
  const tt = ' ' + norm(title) + ' ', tn = count(tt, TITLE_NOISE), td = count(tt, TITLE_DEAL);
  // pages « offre / opportunité commerciale » : elles donnent des idées, mais ce n'est pas une OPS réalisée
  const offre = /\/(werbeprodukte|werbeloesungen|werbelosungen|opportunities|latest-opportunities|offre|marque|produits?|products?|formats?|alle-news)(\/|$)/.test(u) || /offres? et solutions|werbeprodukte|opportunity|werbeloesungen|werbelosungen/i.test(String(title));
  // programmes cités sans aucune mécanique de marque (listes de grille, audiences) = très peu de valeur ; avec mécanique = utile
  const progPts = m > 0 ? Math.min(p, 4) * 5 : Math.min(p, 2) * 2;
  const sc = Math.min(100, (vitrine && !cas ? -25 : 0) + (offre && !cas ? -30 : 0) + (cas ? 10 : 0) + m * 6 + progPts + s * 14 + cross * 12 + Math.min(td, 2) * 8 - n * 8 - tn * 14 + (meta.dateKind === 'fresh' ? 8 : 0) - (meta.dateKind === 'old' ? 10 : 0));
  return {score: Math.max(0, sc), mech: m, prog: p, strong: s, noise: n, cross};
}
/* Meilleures phrases de preuve (celles qui contiennent le plus d'indices), puis un extrait de 80 à 120 mots. */
function evidence(text, k = 3) {
  const ss = sentences(text).map((s, i) => { const h = ' ' + norm(s) + ' '; return {s, i, v: count(h, STRONG) * 3 + count(h, MECH) + count(h, PROG) * 0.7 + (/[×]|\bavec\b|\bwith\b|\bmit\b/.test(s) ? 0.4 : 0)}; });
  return ss.filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, k).sort((a, b) => a.i - b.i).map(x => x.s.length > 280 ? x.s.slice(0, 277) + '…' : x.s);
}
function extract(text, words = 110) {
  const w = String(text).replace(/\s+/g, ' ').trim().split(' '); return w.slice(0, words).join(' ') + (w.length > words ? ' …' : '');
}
function dateKind(pub, today, days = 60) {
  if (!pub) return 'unknown'; const d = (Date.parse(today) - Date.parse(pub)) / 864e5;
  return d < 0 ? 'fresh' : d <= days ? 'fresh' : d <= 365 ? 'recent' : 'old';
}
module.exports = {score, evidence, extract, dateKind, sentences};
