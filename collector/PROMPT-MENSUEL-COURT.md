# Prompt mensuel court (BROUILLON — NON appliqué à la tâche planifiée)

À utiliser seulement après validation du pilote ET preuve que la session mensuelle peut exécuter le collecteur (ou lire le dernier lot). La tâche actuelle `Veille OPS mensuelle TF1 PUB` n'a pas été modifiée.

---
Veille OPS mensuelle TF1 PUB. Un seul agent, une seule session, pas de sous-agent par défaut. Cadre complet dans AGENT-PROMPT.md (schéma, charte, règles de Seb) : le relire d'abord.

1. Mot de passe équipe : variable VEILLE_PASS (voir l'instruction existante). Ne jamais l'écrire dans un fichier, un commit ou un compte rendu.
2. Charger le dernier lot du collecteur (`collector-data/lot-*.enc.json`, déchiffré avec COLLECT_PASS) et son rapport de couverture. Si le lot manque, a plus de 35 jours ou est invalide : conserver la production, utiliser la méthode actuelle de AGENT-PROMPT.md en mode réduit (40 recherches max) et le dire dans le compte rendu avec la date de fraîcheur.
3. Vérifier la fraîcheur et les limites restantes. Priorité : concurrents directs (M6 Unlimited, FranceTV Publicité, CANAL+ Brand Solutions, RMC BFM Ads) ; garder une part de découverte mondiale (~10 %).
4. Pour chaque piste : identifier (1) le programme précis, (2) la règle/séquence/mise en scène du programme que la marque utilise concrètement, (3) la preuve. Simple logo, sponsoring, célébrité seule, spot IA, offre commerciale, actualité TF1/TF1 Info : écartés. Mécanique non prouvée : radar.
5. Budget : 40 recherches Claude (15 concurrents, 15 vérifications, 10 exploration internationale) ; reporter le reste et l'expliquer. Alerte à 75 %, garder la fin pour la validation.
6. Écrire une seule fois, en français naturel, les fiches éligibles (schéma validé, faits / résultats annoncés par l'annonceur / idées TF1 PUB séparés). Une image principale vérifiée (≥ 800 px, lien réel avec l'OPS, crédit) sinon radar.
7. Fusion sécurisée : `merge.js` (--check, --audit-images). Comparer avant/après avec `collector/baseline.js`. Publier seulement si tout passe ; recharger l'état le plus récent avant le push (modifs manuelles concurrentes) ; jamais de force-push.
8. Compte rendu : découvertes, angles morts, quotas, erreurs, reports. Ne pas annoncer « rien de neuf » si la collecte a échoué.
---
