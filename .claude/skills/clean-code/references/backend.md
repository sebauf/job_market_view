# Backend — NestJS 11, DDD + CQRS-lite

Même architecture que le backend de item_scrapper : le backend est le seul
composant applicatif qui lit la base pour l'affichage. Ici il est presque
entièrement en lecture (les données sont écrites par le pipeline).

## Frontières (à corriger si violées)

`domain` → rien · `application` → `domain` · `infrastructure` et `interface` → tout.

- Aucun fichier sous `domain/` n'importe `@nestjs/*` ni `mongodb`.
- `application/` n'importe pas `infrastructure/` : elle dépend de **ports**
  (`application/ports/*.read-model.ts`), implémentés dans `infrastructure/`.
- Entre modules, à sens unique et sans cycle ; jamais l'`infrastructure/` d'un
  autre module. Ce que plusieurs modules partagent va dans `src/shared/`
  (`RomeCode`, `RegionCode`, `ContractCategory`, `UserId`).
- Le domaine ne connaît pas HTTP : il lève une `DomainError`, la traduction en
  400 / 404 / 409 se fait une seule fois, dans un filtre d'exception.

## Où placer quoi

| Besoin | Emplacement | Exemple |
|---|---|---|
| Valider une valeur une fois pour toutes | objet-valeur (`domain/`) : constructeur privé, `static create(raw: unknown)`, immuable | `RomeCode` (une lettre + 4 chiffres), `OfferSearch`, `MarketScope` |
| Une politique métier chiffrée | module de politique, **seul propriétaire** du seuil | effectif minimal pour afficher une médiane de salaire |
| Lire pour un écran | `application/queries/*.query.ts` + port `*.read-model.ts` (classe abstraite, jeton d'injection), structure plate | `GetSalaryTrendQuery`, `MarketReadModel` |
| Agrégation Mongo, mapping document → DTO | `infrastructure/` (`mongo-*.read-model.ts`, `*.mapper.ts`) | |
| Valider la requête HTTP, décrire le contrat | `interface/` (controller + `dto/`) | |
| Doubles de test | `<module>/testing/` (exclu du build) | |

## Règles

- Champs absents = `null`, **jamais** `undefined`.
- Les valeurs calculées (variation sur 4 semaines, médiane masquée faute
  d'effectif) sont produites ici ou dans le pipeline : le frontend n'a aucune
  règle métier.
- Chaque erreur porte un `code` stable en anglais majuscule et un message en
  français.
- Un DTO modifié implique `npm run gen:api` dans `frontend/`.
- Fichiers en kebab-case, suffixe = rôle (`rome-code.ts`,
  `get-rome-trends.query.ts`, `mongo-rome-trends.read-model.ts`), test à côté
  (`*.spec.ts`).

## Tests (Jest)

- Domaine et queries testés sans base ni HTTP, avec les doubles de `testing/`.
- Noms en français, décrivant le comportement :
  `it('masque la médiane sous l\'effectif minimal')`.
