import Link from 'next/link';
import { LinkPending } from '@/components/LinkPending';

export default function OfferNotFound() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12 text-center">
      <h1 className="text-lg font-semibold">Offre introuvable</h1>
      <p className="mt-1 text-sm text-muted">Cette offre n’a jamais été vue par la collecte.</p>
      <Link href="/offers" className="mt-4 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
        Retour aux offres
        <LinkPending className="size-3.5" />
      </Link>
    </main>
  );
}
