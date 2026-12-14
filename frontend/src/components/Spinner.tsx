/**
 * Indicateur de chargement : un arc qui tourne, à la couleur du texte qui
 * l'entoure (`currentColor`), donc lisible sur un bouton plein comme sur un
 * lien. Purement décoratif (`aria-hidden`) : l'état « occupé » est porté par
 * l'élément qui charge (`aria-busy`, libellé « Recherche… »), pas par le dessin.
 *
 * Animation et délai d'apparition dans `globals.css` (`.loading-spinner`).
 * Composant sans état ni hook : utilisable côté serveur comme côté client.
 */
export function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={`loading-spinner shrink-0 ${className}`}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
