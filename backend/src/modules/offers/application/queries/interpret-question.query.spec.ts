import { QuestionInterpreter } from '../ports/question-interpreter';
import { InterpretQuestionQuery } from './interpret-question.query';

class FakeInterpreter extends QuestionInterpreter {
  readonly model = 'faux-modele';
  calls: string[] = [];

  constructor(private readonly answer: unknown) {
    super();
  }

  interpret(question: string): Promise<unknown> {
    this.calls.push(question);
    return Promise.resolve(this.answer);
  }
}

describe('InterpretQuestionQuery', () => {
  const clock = () => new Date('2026-12-14T10:00:00Z');

  it('valide la question, puis la réponse du modèle', async () => {
    const interpreter = new FakeInterpreter({ keywords: 'serveur', region: 'Bretagne', contract: 'stage' });

    const result = await new InterpretQuestionQuery(interpreter, clock).execute('  serveur  en Bretagne ');

    expect(interpreter.calls).toEqual(['serveur en Bretagne']);
    expect(result).toEqual({
      question: 'serveur en Bretagne',
      criteria: { q: 'serveur', region: '53', contract: null, salaryMin: null, salaryMax: null },
      ignored: ['contrat inconnu : stage'],
      model: 'faux-modele',
    });
  });

  it('ne réinterroge pas le modèle pour la même question à la casse près', async () => {
    const interpreter = new FakeInterpreter({});
    const query = new InterpretQuestionQuery(interpreter, clock);

    await query.execute('Serveur à Brest');
    await query.execute('serveur a brest');

    expect(interpreter.calls).toHaveLength(1);
  });

  it('refuse une question vide sans appeler le modèle', async () => {
    const interpreter = new FakeInterpreter({});

    expect(() => new InterpretQuestionQuery(interpreter, clock).execute(' ')).toThrow(
      expect.objectContaining({ code: 'INVALID_QUESTION' }) as Error,
    );
    expect(interpreter.calls).toEqual([]);
  });
});
