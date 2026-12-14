import { Inject, Injectable } from '@nestjs/common';
import { TtlCache } from 'src/shared/infrastructure/cache/ttl-cache';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { InterpretedQuestion, parseQuestion, questionKey, toSearchCriteria } from '../../domain/natural-search';
import { QuestionInterpreter } from '../ports/question-interpreter';

/**
 * Durée de vie d'une interprétation en cache : elle ne dépend pas des offres
 * (seulement de la question et du modèle, à température 0), une heure évite
 * de refaire plusieurs secondes de calcul CPU quand on revient en arrière.
 */
export const INTERPRETATION_CACHE_TTL_MS = 60 * 60 * 1000;

export interface InterpretationResult extends InterpretedQuestion {
  model: string | null;
}

/** Traduit une question en filtres de la liste d'offres. */
@Injectable()
export class InterpretQuestionQuery {
  private readonly cache: TtlCache;

  constructor(
    private readonly interpreter: QuestionInterpreter,
    @Inject(CLOCK) clock: Clock,
  ) {
    this.cache = new TtlCache(INTERPRETATION_CACHE_TTL_MS, clock);
  }

  execute(rawQuestion: unknown): Promise<InterpretationResult> {
    const question = parseQuestion(rawQuestion);
    return this.cache.get(questionKey(question), async () => {
      const answer = await this.interpreter.interpret(question);
      return { question, ...toSearchCriteria(answer, question), model: this.interpreter.model };
    });
  }
}
