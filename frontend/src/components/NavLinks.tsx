'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LinkPending } from './LinkPending';

/**
 * Navigation principale : en ligne dans l'en-tête sur grand écran, barre
 * d'onglets fixée en bas sur téléphone — là où tombe le pouce, et là où
 * l'app installée (sans barre d'adresse) a besoin d'une navigation visible.
 */
const links = [
  {
    href: '/',
    label: 'Accueil',
    icon: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  },
  {
    href: '/offers',
    label: 'Offres',
    icon: 'M10 6V5a2 2 0 012-2h0a2 2 0 012 2v1m-9 0h14a1 1 0 011 1v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a1 1 0 011-1z',
  },
  {
    href: '/jobs',
    label: 'Métiers',
    icon: 'M4 19h16M7 16V9m5 7V5m5 11v-4',
  },
  {
    href: '/regions',
    label: 'Régions',
    icon: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zm0-8a3 3 0 100-6 3 3 0 000 6z',
  },
  {
    href: '/departements',
    label: 'Départements',
    icon: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14',
  },
];

export function isActive(linkHref: string, pathname: string): boolean {
  if (linkHref === '/') return pathname === '/';
  return pathname === linkHref || pathname.startsWith(`${linkHref}/`);
}

function Icon({ path }: { path: string }) {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
    </svg>
  );
}

export function NavLinks() {
  const pathname = usePathname();

  return (
    <>
      <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-1 ml-6 border-l border-border-subtle pl-6">
        {links.map((link) => {
          const active = isActive(link.href, pathname);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                active ? 'bg-accent-soft text-accent' : 'text-muted hover:text-foreground hover:bg-surface-hover'
              }`}
            >
              {link.label}
              <LinkPending className="size-3.5" />
            </Link>
          );
        })}
      </nav>

      <nav
        aria-label="Navigation mobile"
        className="fixed bottom-0 left-0 right-0 bg-surface/95 backdrop-blur-sm border-t border-border z-30 md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex">
          {links.map((link) => {
            const active = isActive(link.href, pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex-1 flex flex-col items-center gap-1 py-2.5 transition-colors ${
                  active ? 'text-accent' : 'text-faint hover:text-foreground hover:bg-surface-hover'
                }`}
              >
                {active && <span className="absolute top-0 inset-x-6 h-0.5 rounded-full bg-accent" />}
                <LinkPending className="size-5" idle={<Icon path={link.icon} />} />
                <span className="text-[11px] font-medium">{link.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
