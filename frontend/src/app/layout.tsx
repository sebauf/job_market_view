import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { auth } from '@/auth';
import { LinkPending } from '@/components/LinkPending';
import { NavLinks } from '@/components/NavLinks';
import { UserMenu } from '@/components/UserMenu';
import './globals.css';

export const metadata: Metadata = {
  title: 'Marché de l’emploi',
  description: 'Offres d’emploi France Travail, métiers qui recrutent, salaires et régions',
  // iOS ignore les icônes du manifeste : il lui faut son apple-touch-icon
  // (opaque — il remplit la transparence en noir et arrondit lui-même).
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  // Ouverte depuis l'écran d'accueil d'un iPhone : plein écran, sous ce nom.
  appleWebApp: { capable: true, title: 'Emploi', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  // `viewport-fit=cover` : l'app installée occupe tout l'écran de l'iPhone ;
  // la barre d'onglets se décale de la zone du geste d'accueil
  // (`env(safe-area-inset-bottom)`, cf. NavLinks).
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#131a26' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Sans session (page de connexion), l'en-tête se réduit au logo : la
  // navigation ne mènerait qu'à des redirections vers /login.
  const session = await auth();
  const email = session?.user?.email ?? null;

  return (
    <html lang="fr">
      <body className="min-h-screen bg-background text-foreground antialiased">
        <header className="bg-surface border-b border-border-subtle sticky top-0 z-20 shadow-sm pt-[env(safe-area-inset-top)]">
          <div className="max-w-5xl mx-auto px-4 h-14 flex items-center">
            <Link
              href="/"
              className="flex items-center gap-2 font-bold text-foreground hover:text-accent transition-colors shrink-0"
            >
              <span className="text-xl leading-none" aria-hidden>
                💼
              </span>
              <span className="text-base tracking-tight">Marché de l’emploi</span>
              <LinkPending className="size-3.5" />
            </Link>
            {email && (
              <>
                <NavLinks />
                <UserMenu name={session?.user?.name ?? null} email={email} />
              </>
            )}
          </div>
        </header>

        {/* pb-20 sur mobile : place pour la barre d'onglets fixée en bas */}
        <div className={email ? 'pb-20 md:pb-0' : undefined}>{children}</div>
      </body>
    </html>
  );
}
