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

  it('rapporte toutes les erreurs en une fois', () => {
    expect(() => AppConfig.fromEnv({ PORT: 'abc' })).toThrow(/MONGODB_URI.*\n.*PORT/s);
  });
});
