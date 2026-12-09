/**
 * Génère les icônes de la PWA (même principe que dans item_scrapper).
 *
 * Ne fait pas partie du build : les PNG produits sont versionnés dans
 * `public/icons/`. À relancer seulement pour changer d'icône :
 *
 *   NODE_PATH=$(npm root -g) node scripts/generate-icons.mjs
 *
 * Prérequis (hors dépendances du frontend, volontairement) : Playwright avec
 * Chromium. Le motif — une mallette et une courbe montante — est dessiné au
 * canvas, sans police : le rendu ne dépend pas de la machine.
 *
 * Trois variantes, parce que chaque plateforme traite l'icône différemment :
 * - `icon-*.png` (purpose « any ») : carré arrondi, le motif occupe l'icône ;
 * - `maskable-*.png` : fond plein jusqu'aux bords, motif dans la zone sûre
 *   (cercle central de 80 % du côté) — Android découpe l'icône selon le
 *   lanceur et rognerait un motif pleine taille ;
 * - `apple-touch-icon.png` : fond plein, iOS arrondit lui-même les coins.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

/** `--color-accent` de globals.css. */
const BACKGROUND = '#4f46e5';
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const VARIANTS = [
  { file: 'icon-192.png', size: 192, scale: 0.78, rounded: true },
  { file: 'icon-512.png', size: 512, scale: 0.78, rounded: true },
  { file: 'maskable-192.png', size: 192, scale: 0.55, rounded: false },
  { file: 'maskable-512.png', size: 512, scale: 0.55, rounded: false },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.66, rounded: false },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const variant of VARIANTS) {
    const dataUrl = await page.evaluate(
      ({ size, scale, rounded, background }) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = background;
        ctx.beginPath();
        ctx.roundRect(0, 0, size, size, rounded ? size * 0.22 : 0);
        ctx.fill();

        // Motif sur une grille de 100 × 100, centrée et mise à l'échelle.
        const unit = (size * scale) / 100;
        ctx.translate((size - 100 * unit) / 2, (size - 100 * unit) / 2);
        ctx.scale(unit, unit);
        ctx.strokeStyle = '#ffffff';
        ctx.fillStyle = '#ffffff';
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        // Poignée puis corps de la mallette.
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.roundRect(36, 12, 28, 16, 5);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(6, 26, 88, 66, 10);
        ctx.fill();
        // Courbe montante, découpée dans le corps.
        ctx.strokeStyle = background;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(20, 76);
        ctx.lineTo(40, 58);
        ctx.lineTo(54, 68);
        ctx.lineTo(80, 42);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(66, 41);
        ctx.lineTo(81, 41);
        ctx.lineTo(81, 56);
        ctx.stroke();
        return canvas.toDataURL('image/png');
      },
      { ...variant, background: BACKGROUND },
    );
    writeFileSync(join(OUT_DIR, variant.file), Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`${variant.file} (${variant.size}×${variant.size})`);
  }
} finally {
  await browser.close();
}
