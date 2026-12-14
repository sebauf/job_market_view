import { MAX_QUESTION_LENGTH, type AskParams } from '@/lib/search-params';
import { SubmitButton } from './SubmitButton';

/** Message de chaque code d'erreur du backend ; tout autre code : indisponibilité passagère. */
const ERROR_MESSAGES: Record<string, string> = {
  ASSISTANT_DISABLED: 'La recherche en langage naturel n’est pas activée sur ce serveur. Utilisez les filtres ci-dessous.',
  INVALID_QUESTION: `Question vide ou trop longue (${MAX_QUESTION_LENGTH} caractères au plus).`,
};
const UNAVAILABLE = 'L’assistant n’a pas pu répondre. Réessayez dans un instant, ou utilisez les filtres ci-dessous.';

/**
 * Recherche en langage naturel : « CDI de développeur à Lyon, au moins
 * 45k ». Formulaire GET vers `/offers/ask` (sans JavaScript, comme les
 * filtres) qui revient sur `/offers` avec les filtres déduits. Le bandeau
 * dit d'où viennent les filtres affichés, pour qu'on sache les corriger.
 *
 * Le modèle local tourne sur CPU : la réponse peut prendre plusieurs
 * secondes, d'où la roue et le libellé « Analyse… » du bouton pendant
 * l'attente (`SubmitButton`).
 */
export function AskForm({ ask }: { ask: AskParams }) {
  const failed = ask.error !== null;
  return (
    <form method="get" action="/offers/ask" className="space-y-1.5">
      <label className="flex gap-2">
        <span className="sr-only">Décrivez l’emploi que vous cherchez</span>
        <input
          type="search"
          name="question"
          defaultValue={ask.question ?? ''}
          placeholder="Décrivez ce que vous cherchez : « CDI de comptable à Nantes, 35k »"
          maxLength={MAX_QUESTION_LENGTH}
          className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground"
        />
        <SubmitButton
          pendingLabel="Analyse…"
          className="shrink-0 rounded-xl border border-accent px-4 py-2 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-on-accent"
        >
          Demander
        </SubmitButton>
      </label>
      {ask.question !== null && (
        <p role="status" className={`text-xs ${failed ? 'text-danger' : 'text-muted'}`}>
          {failed
            ? (ERROR_MESSAGES[ask.error ?? ''] ?? UNAVAILABLE)
            : 'Filtres déduits de votre demande par l’assistant local. Vérifiez-les et ajustez-les ci-dessous.'}
        </p>
      )}
    </form>
  );
}
