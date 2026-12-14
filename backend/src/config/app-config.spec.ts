import { AppConfig } from './app-config';

/**
 * La promesse de AppConfig : le processus refuse de démarrer sur une
 * configuration douteuse. Ces tests vérifient surtout ce qui *échoue*.
 */
describe('AppConfig', () => {
  const validEnv = {
    MONGODB_URI: 'mongodb://localhost:27017',
    BACKEND_AUTH_SECRET: 's'.repeat(32),
  } as NodeJS.ProcessEnv;

  it('applique les valeurs par défaut', () => {
    const config = AppConfig.fromEnv(validEnv);

    expect(config.mongodbDatabase).toBe('job_market');
    expect(config.port).toBe(3001);
    expect(config.corsOrigins).toEqual([]);
  });

  it('trime les valeurs', () => {
    const config = AppConfig.fromEnv({ ...validEnv, MONGODB_URI: '  mongodb://h:27017  ', PORT: ' 8080 ' });

    expect([config.mongodbUri, config.port]).toEqual(['mongodb://h:27017', 8080]);
  });

  it('découpe la liste des origines CORS et la fige', () => {
    const config = AppConfig.fromEnv({ ...validEnv, CORS_ORIGINS: 'https://a.example , ,https://b.example' });

    expect(config.corsOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(() => (config.corsOrigins as string[]).push('https://pirate.example')).toThrow();
  });

  it("n'accepte que les jetons du frontend", () => {
    expect(AppConfig.fromEnv(validEnv).tokenIssuers).toEqual([
      { issuer: 'job-market-frontend', secret: 's'.repeat(32) },
    ]);
  });

  it.each([
    ['une URI absente', {}],
    ['une URI au mauvais schéma', { MONGODB_URI: 'postgres://localhost' }],
    ['une base vide', { ...validEnv, MONGODB_DATABASE: '   ' }],
    ['un port non numérique', { ...validEnv, PORT: 'huit-mille' }],
    ['un port hors bornes', { ...validEnv, PORT: '70000' }],
    ['un secret absent', { ...validEnv, BACKEND_AUTH_SECRET: '' }],
    ['un secret trop court', { ...validEnv, BACKEND_AUTH_SECRET: 'court' }],
  ])('refuse %s', (_label, env) => {
    expect(() => AppConfig.fromEnv(env)).toThrow(/Configuration invalide/);
  });

  it('laisse le modèle de langage désactivé sans LLM_URL', () => {
    expect(AppConfig.fromEnv(validEnv).llm).toBeNull();
  });

  it('lit le modèle de langage, avec modèle et délai par défaut', () => {
    const config = AppConfig.fromEnv({ ...validEnv, LLM_URL: ' http://ollama:11434/ ' });

    expect(config.llm).toEqual({ url: 'http://ollama:11434', model: 'ministral-3:3b', timeoutMs: 30_000 });
  });

  it('accepte un autre modèle et un autre délai', () => {
    const config = AppConfig.fromEnv({
      ...validEnv,
      LLM_URL: 'http://192.168.1.20:11434',
      LLM_MODEL: 'qwen3:4b-instruct',
      LLM_TIMEOUT_MS: '60000',
    });

    expect(config.llm).toMatchObject({ model: 'qwen3:4b-instruct', timeoutMs: 60_000 });
  });

  it.each([
    ['une URL sans schéma', { LLM_URL: 'ollama:11434' }],
    ['un délai non numérique', { LLM_URL: 'http://ollama:11434', LLM_TIMEOUT_MS: 'long' }],
    ['un délai démesuré', { LLM_URL: 'http://ollama:11434', LLM_TIMEOUT_MS: '600000' }],
  ])('refuse %s', (_label, env) => {
    expect(() => AppConfig.fromEnv({ ...validEnv, ...env })).toThrow(/LLM_/);
  });

  it('rapporte toutes les erreurs en une fois', () => {
    expect(() => AppConfig.fromEnv({ PORT: 'abc' })).toThrow(/MONGODB_URI.*\n.*PORT/s);
  });
});
