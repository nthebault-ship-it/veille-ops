# Collecteur Veille OPS (sans IA)

**À quoi ça sert** : lire les sites de la veille sans consommer de jetons, repérer les pages nouvelles ou modifiées, écarter les doublons, classer les pistes. Claude, une fois par mois, ne lit que la sélection.

## Fichiers
- `sources.json` : registre public des sources (aucune donnée métier, aucun secret).
- `collect.js` : le collecteur. `COLLECT_PASS=… node collector/collect.js [--only id1,id2] [--max-pages 12] [--lot 50] [--dry]`
- `known.js` : étape de publication (a besoin des **deux** mots de passe) : copie chiffrée des cas déjà connus, pour éviter les doublons.
- `baseline.js` : empreintes du catalogue (`save` / `check`) pour prouver qu'aucune fiche ni image n'a bougé.
- `metrics.js` : tableau de bord technique. `test/run.js` : 16 tests sans réseau.
- `lib/` : réseau poli (robots.txt, délai par domaine, taille limitée, aucun contournement), extraction, score, mémoire chiffrée.
- `../.github/workflows/collecte.yml` : collecte automatique **livrée désactivée** (déclenchement manuel uniquement).

## Règles tenues
- Mot de passe : le collecteur n'utilise que `COLLECT_PASS` (différent de celui de l'équipe). Le dépôt est **public** : tout ce qui est écrit dans `collector-data/` est chiffré (AES-256-GCM, comme le catalogue).
- Aucun CAPTCHA/paywall/connexion contourné, aucun faux navigateur, aucun proxy tournant. Un 403, un 429, une page vide ou de consentement reste **non lue** et le dit.
- Le score **ordonne** les pistes, il ne rejette jamais. 10 % du lot est réservé à des cas atypiques (autres pays/langues, signal « Marque × Programme »).
- Statuts de source : index consulté · partiellement accessible · bloquée · indisponible temporairement · non lisible · page JavaScript. (« Fiche détaillée lue » et « aucune nouveauté » sont posés par Claude à la lecture.)
- Un lot est une liste de pistes **avec preuves courtes** (≈ 100 mots + meilleures phrases + image) ; il ne contient jamais de fiche finale.

## Reprise / retour arrière
1. Avant tout : `VEILLE_PASS=… node collector/baseline.js save /chemin/hors-depot/ref.json`
2. Après une édition : `VEILLE_PASS=… node collector/baseline.js check /chemin/hors-depot/ref.json` doit répondre « OK ».
3. En cas de souci : `git show <dernier commit validé>:ops-data.enc.js > ops-data.enc.js` puis `git push` ; relancer `check`. Testé sur copie (fiche fictive ajoutée puis retirée, fichier identique à la production).
4. Interrupteur : ne pas activer le bloc `schedule` du workflow, ou désactiver le workflow dans l'onglet Actions. Le collecteur n'écrit jamais dans `ops-data.enc.js`.

## Maintenance
- Ajouter/retirer une source : une ligne dans `sources.json` (vérifier nom actuel, domaine et redirections ; ex. `altice-media-ads` = ancien nom de `rmc-bfm-ads`).
- Mémoire des pages : `collector-data/registre.enc.json` (empreinte du texte utile, sans menus ni bandeaux). Une page inchangée n'est jamais renvoyée.
