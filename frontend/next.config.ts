import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Pas de serverActions.allowedOrigins : le contrôle CSRF de Next.js compare
  // l'origine à x-forwarded-host, que Traefik transmet tel quel (cf.
  // k8s/base/frontend-ingress.yaml). Ne pas mettre devant le frontend de proxy
  // qui réécrit le Host.
};

export default nextConfig;
