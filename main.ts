// WINGFORGE hand-in program (Node 22).
// Builds the make.fun dossier from this repository and, when an output
// directory is named, copies the playable game and its screenshots there.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const caps = {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
};

const dossier = buildDossier(root, caps);
const outDir = process.env.MAKEFUN_OUTPUT_DIR;
if (outDir) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });
  cpSync(join(root, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  console.log(`WINGFORGE dossier: ${dossier.length} bytes -> ${join(outDir, 'dossier.json')}`);
} else {
  console.log(`WINGFORGE dossier: ${dossier.length} bytes (set MAKEFUN_OUTPUT_DIR to write it out)`);
}
