/**
 * Port vers le modèle de langage qui interprète une question. L'adaptateur ne
 * fait que de l'entrée-sortie : il rend la réponse JSON **brute** du modèle,
 * que `toSearchCriteria` (domaine) valide ensuite. Il lève
 * `AssistantUnavailable` ou `AssistantDisabled`, jamais une erreur réseau nue.
 */
export abstract class QuestionInterpreter {
  /** Nom du modèle, affiché avec le résultat (« interprété par ministral-3:3b »). */
  abstract readonly model: string | null;
  abstract interpret(question: string): Promise<unknown>;
}
