# Frontend — Next.js 15, React 19, Tailwind CSS v4, Auth.js v5

Même socle que le frontend de item_scrapper (connexion Google, appels au
backend côté serveur, aucun driver de base).

## Principe directeur : le frontend ne possède aucune règle métier

Variations, médianes, seuils d'effectif, libellés de métiers : tout vient du
backend. Le frontend **affiche** et **met en forme**. Un seuil ou un calcul
réécrit ici est un constat « à corriger ».

## Frontières (à corriger si violées)

- **Un seul accès aux données** : `src/lib/api.ts`. Aucun `fetch` vers le
  backend ailleurs, aucun driver Mongo.
- `api.ts` et `internal-token.ts` importent `'server-only'`.
- Les appels partent du serveur (Server Components, Server Actions).
- `src/lib/api-types.ts` est **généré** (`npm run gen:api`).

## Où placer quoi

| Besoin | Emplacement |
|---|---|
| Page, chargement des données | `src/app/**/page.tsx` (Server Component) |
| Graphiques, carte, filtres interactifs | `src/components/*.tsx` avec `'use client'`, le plus bas possible dans l'arbre |
| Analyse de l'URL (filtres métier, territoire, période) | `src/lib/search-params.ts` |
| Mise en forme (montants en euros, dates à l'heure de Paris, pourcentages) | `src/lib/format.ts` |

## Règles propres au frontend

- Champs de l'API absents = `null` : tester `!== null`, jamais `!== undefined`.
- Dates affichées en `Europe/Paris` explicitement.
- **Mention de la source** sur chaque écran : « Source : France Travail, API
  Offres d'emploi », avec la date des données et un lien.
- Chaque médiane affichée montre son effectif.
- **Tout ce qui charge des données montre qu'il charge**, et réagit au
  survol : `<LinkPending />` dans chaque `<Link>` interne (`useLinkStatus`),
  `<SubmitButton>` pour chaque envoi de formulaire (GET natif ou Server
  Action), `useTransition` pour une navigation par `router.push`. La roue
  vient de `Spinner` (apparition après 150 ms, `globals.css`) ; pas d'autre
  indicateur ad hoc.

## Tests (Vitest + Testing Library, jsdom)

- Un `*.test.tsx` à côté de chaque composant, un `*.test.ts` à côté de chaque
  module de `lib/`.
- Interroger le DOM comme un utilisateur (rôle, libellé, texte).
- Noms en français : `it('affiche « effectif insuffisant » plutôt qu\'une médiane')`.
