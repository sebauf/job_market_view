# Pipeline — Python 3, pymongo, requests (collecte, raffinage, agrégats)

Les conventions reprennent celles du pipeline de item_scrapper, qui ont fait
leurs preuves (tests sans base ni réseau, agrégations vérifiées en CI). La
collecte et la normalisation existent ; le reste du raffinage et les agrégats sont à venir : mettre ce fichier à
jour avec eux.

## Organisation

```
src/config.py                DB_NAME, mongodb_uri(), identifiants France Travail (lus à l'appel, pas à l'import)
src/database.py              open_database() — seul endroit qui ouvre une connexion
src/clock.py                 horloge par défaut — seul endroit qui lit l'heure système
src/france_travail/          client de l'API : jeton OAuth2, limiteur de débit, pagination, référentiels
src/collect/                 balayage complet : découpage en tranches (slicing), parcours (scan),
                             écriture (store), fermeture des offres disparues (close_offers),
                             point d'entrée (full_scan)
src/maintenance/             purge_raw — seule suppression de données
src/refine/                  normalisation (normalize) : lieu (geography, regions), contrat et temps
                             de travail (contract), salaire (salary, salary_value, minimum_wage),
                             entreprise (company) ; à venir : ROME, doublons, durées de vie
src/aggregate/               (à venir) stock_daily et agrégats mensuels lus par le backend
```

Chaque module exécutable a son `if __name__ == "__main__":` et se lance par
`python -m src.<chemin>` ; la logique vit dans des fonctions importables, pas
dans le bloc `__main__`, qui se limite à `with open_database() as db:` et un
appel. Ce sont ces commandes que lancent les tâches Airflow.

## Règles propres au pipeline

- **La base est un paramètre.** Une fonction qui lit ou écrit Mongo reçoit
  `db: Database` ; elle n'ouvre pas sa propre connexion — seuls les points
  d'entrée appellent `open_database()`. C'est ce qui permet aux tests de lui
  passer un `mongomock`.
- **Le client HTTP est un paramètre.** La collecte reçoit le client France
  Travail (ou une fonction `fetch_page`), jamais une URL en dur : les tests lui
  passent des réponses enregistrées.
- **L'horloge est un paramètre** dès qu'une règle dépend de la date
  (`now: datetime | None = None`). Un `datetime.now()` enfoui dans une règle la
  rend intestable — et la fermeture des offres dépend entièrement de la date du
  balayage.
- **Séparer lecture, règle et écriture** : `parse_*` / `split_*` / `normalize_*`
  purs (libellé de salaire, découpage d'une tranche trop large), encadrés par
  une fonction d'orchestration qui fait les I/O. Un constat si une règle fait
  aussi un `update_many`.
- **Seuils en constantes de module** en MAJUSCULES, avec leur unité et leur
  origine en commentaire : `MAX_RESULTS_PER_QUERY = 1150` (plafond de l'API),
  `PAGE_SIZE = 150`, `MAX_CALLS_PER_SECOND`, `CLOSE_AFTER_MISSED_SCANS`,
  `HOURS_PER_MONTH = 151.67` (35 h × 52 / 12). Un seuil partagé avec le backend
  (fenêtre de fraîcheur, effectif minimal pour publier une médiane) est rappelé
  des deux côtés.
- **Le balayage ne ferme une offre que si le balayage est complet.** Un
  balayage dont une tranche a échoué ne doit fermer aucune offre : sinon une
  panne réseau se lit comme une vague de recrutements pourvus.
- **Erreurs** : une exception nommée pour un refus prévu
  (`TokenRefusedError`, `ApiUnavailableError`), qui ne touche à rien avant
  d'être levée. Un `except Exception` large n'est admis qu'à une frontière où
  l'échec ne doit pas tout arrêter, **avec journalisation et la raison sur la
  ligne** : `except Exception as error:  # noqa: BLE001 — une tranche ratée ne doit pas arrêter le balayage`.
- **Une normalisation versionnée.** Les règles de `src/refine/` écrivent
  `offers.normalized` avec `NORMALIZATION_VERSION` ; changer une règle sans
  incrémenter la version laisse le stock calculé avec l'ancienne. Une anomalie
  (salaire sous le SMIC, bornes inversées) devient un drapeau, jamais une
  correction silencieuse. Une correction n'est admise que si elle est sûre
  et **porte son drapeau** en gardant la valeur saisie (période corrigée :
  `period_corrected` + `declaredPeriod`).
- **Une valeur qui dépend de la date se lit dans une table datée**, pas dans
  une constante « en vigueur » à mettre à jour (SMIC : `minimum_wage.py`,
  choisi selon `dateCreation`) : recalculer le stock ne doit pas juger une
  offre ancienne avec un barème postérieur.
- **Au-delà de trois paramètres, un objet-valeur figé** (`SalaryContext`,
  `@dataclass(frozen=True)`) plutôt qu'une liste de positionnels.
- **Seule la purge du brut supprime des données** (`offers_raw` au-delà de la
  rétention). Les offres fermées restent dans `offers` : elles sont
  l'historique.
- **Secrets** : identifiant et secret client lus dans l'environnement, jamais
  écrits dans un log, un message d'erreur ou un fichier versionné (le dépôt est
  public).
- Annotations de type sur les fonctions publiques ; `X | None` plutôt
  qu'`Optional[X]`.

## Agrégations

- Une agrégation Mongo se garde d'un bloc quand elle se lit d'un bloc ;
  extraire une étape seulement si elle est réutilisée ou testée isolément.
- Toute médiane publiée porte son effectif (`n_offers`) : le backend décide de
  l'afficher ou non, le pipeline ne jette pas l'information.

## Tests (`pytest`, `python -m pytest`)

- Fixtures communes dans `tests/conftest.py` (`db` = `mongomock` neuf, `today`,
  une fabrique d'offres) : les réutiliser plutôt que d'en recréer.
- **Exécuter les vraies agrégations** sur `mongomock` ; ne pas remplacer une
  agrégation par un mock de son résultat.
- Les réponses de l'API utilisées en test sont des fichiers JSON réels,
  **anonymisés** (contacts retirés), sous `tests/fixtures/`.
- Méthodes nommées en français, décrivant le comportement :
  `test_offre_absente_deux_balayages_est_fermee`,
  `test_salaire_horaire_converti_en_annuel_brut`.
- Aucun test n'accède au réseau.
