'use client';

/**
 * Erreur de rendu (backend injoignable, réponse inattendue). Next masque le
 * message en production : on ne montre qu'une phrase et un moyen de réessayer.
 */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="max-w-5xl mx-auto px-4 py-12 text-center">
      <p className="text-4xl" aria-hidden>
        ⚠️
      </p>
      <h1 className="mt-3 text-lg font-semibold">Les données ne sont pas disponibles</h1>
      <p className="mt-1 text-sm text-muted">Le service ne répond pas pour l’instant. Réessayez dans un moment.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
      >
        Réessayer
      </button>
    </main>
  );
}
