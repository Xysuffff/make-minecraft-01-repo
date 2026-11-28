// HOLLOWFALL — the hand-in program. Node 22, standard library only, no build step:
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Copies game/ and screenshots/ into the output directory (default /output), then writes
// out/dossier.json with the make.fun game library. Nothing of the output directory is removed
// first, and the result depends only on the repository, so the same tree writes the same bytes.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

mkdirSync(out, { recursive: true });

for (const dir of ['game', 'screenshots']) {
  cpSync(join(here, dir), join(out, dir), { recursive: true });
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

console.log(`HOLLOWFALL hand-in written to ${out}`);
