import type { MetadataRoute } from 'next';

/**
 * Manifeste de la PWA, servi par Next.js sur `/manifest.webmanifest` — repris
 * d'item_scrapper.
 *
 * C'est lui qui rend le site **installable** sur l'écran d'accueil : Chrome
 * sur Android propose « Installer l'application », Safari sur iOS passe par
 * Partager → « Sur l'écran d'accueil ». L'app s'ouvre ensuite sans barre
 * d'adresse (`standalone`). Aucun store, aucun compte développeur : l'app
 * installée reste ce site, avec la même session Google et les mêmes règles.
 *
 * Le navigateur télécharge ce fichier et les icônes **sans cookie de
 * session** : ils sont exclus de la garde d'authentification
 * (`middleware.ts`), sinon l'installation échouerait sans message.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Marché de l’emploi',
    short_name: 'Emploi',
    description: 'Offres d’emploi France Travail, métiers qui recrutent, salaires et régions',
    lang: 'fr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // Écran de démarrage : `--color-background` (thème clair) de globals.css.
    background_color: '#f9fafb',
    theme_color: '#ffffff',
    icons: [
      // « any » et « maskable » séparés : une icône « any maskable » serait
      // soit rognée par le lanceur Android, soit minuscule.
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
