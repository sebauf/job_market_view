# Mémoire consolidée des sessions passées

Leçons, pièges et décisions des sessions précédentes que `CLAUDE.md` ne dit pas
encore. Dépôt public : connaissance du code seulement, rien sur le serveur réel,
ses adresses ou une personne. Aucune session consolidée pour l'instant
(créé le 2026-12-09, en reprenant le harnais de item_scrapper).

## Leçons et pièges

- L'API Offres d'emploi plafonne une recherche à 1 150 résultats (index de
  début ≤ 1 000, de fin ≤ 1 149, 150 par page) : toute collecte exhaustive
  découpe en tranches et vérifie le total de l'en-tête `Content-Range`.
- L'API ne garde aucun historique : une offre pourvue disparaît. Les tendances
  n'existent que si le dépôt photographie le stock lui-même, chaque jour.

## Décisions et pourquoi

- Pile reprise de item_scrapper (Airflow + KubernetesPodOperator, MongoDB,
  NestJS, Next.js) pour réutiliser le cluster et ses conventions.
- Périmètre : France entière, tous métiers ROME.

## Procédure de reprise (dreaming incrémental)
1. `list_sessions` (mine) : sessions closes de ce dépôt depuis la dernière consolidation, hors
   autres projets et sessions purement serveur/déploiement.
2. Lecture par lots (sous-agents, `list_events` `kinds: ["user","assistant"]`, remonter avec
   `before_id`) : leçons et décisions seulement, vérifiées dans le code, absentes de `CLAUDE.md`.
3. Fusionner : retirer ce que le code a rendu faux, promouvoir en `CLAUDE.md` ce qui devient
   convention, rayer les défauts corrigés, mettre la date à jour, rester ≤ ~180 lignes.
