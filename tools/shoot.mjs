// Capture the four staged scenes and keep every PNG under the make.fun screenshot cap.
//
//   node tools/shoot.mjs
//
// Starts serve.ts on a free port, renders each scene in shots.json with headless Chrome at
// 1280x720, then quantizes each PNG to an adaptive palette (<=128 colours, fewer only when a
// frame is still too large). Prints the final sizes and exits non-zero if any frame stays over
// the 256 KiB dossier cap. Standard library plus python3's Pillow.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = join(root, 'screenshots');
const manifest = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const LIMIT = 262144;
const TARGET = 250000;
const CHROME = process.env.CHROME ?? 'google-chrome';

mkdirSync(shotsDir, { recursive: true });

const freePort = () =>
  new Promise((ok, bad) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', bad);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => ok(port));
    });
  });

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  throw new Error(`serve.ts never answered on ${url}`);
}

function shoot(file, url) {
  const out = join(shotsDir, file);
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--window-size=1280,720',
    '--force-device-scale-factor=1',
    '--virtual-time-budget=6000',
    `--screenshot=${out}`,
    url,
  ];
  const res = spawnSync(CHROME, args, { encoding: 'utf8', timeout: 90000 });
  if (!existsSync(out)) {
    throw new Error(`Chrome wrote no ${file}: ${res.stderr ?? ''}`);
  }
}

const PY = `import sys
from PIL import Image
path, colors = sys.argv[1], int(sys.argv[2])
im = Image.open(path).convert('RGB')
im.convert('P', palette=Image.ADAPTIVE, colors=colors).save(path, optimize=True)
`;

function quantize(file) {
  for (const colors of [128, 96, 64, 48, 32]) {
    const res = spawnSync('python3', ['-c', PY, join(shotsDir, file), String(colors)], {
      encoding: 'utf8',
    });
    if (res.status !== 0) throw new Error(`Pillow failed on ${file}: ${res.stderr}`);
    if (statSync(join(shotsDir, file)).size < TARGET) return colors;
  }
  return 32;
}

const port = await freePort();
const server = spawn(process.execPath, [join(root, 'serve.ts'), '--port', String(port)], {
  cwd: root,
  stdio: 'ignore',
});
const base = `http://127.0.0.1:${port}/`;

let failed = false;
try {
  await waitForServer(base);
  for (const shot of manifest.shots) {
    const url = base + shot.query.replace(/^\?/, '?');
    shoot(shot.file, url);
    const colors = quantize(shot.file);
    const bytes = statSync(join(shotsDir, shot.file)).size;
    const ok = bytes < LIMIT;
    if (!ok) failed = true;
    console.log(`${ok ? 'ok ' : 'BIG'} ${shot.file}  ${bytes} bytes  (${colors} colours)`);
  }
} finally {
  server.kill('SIGTERM');
}

if (failed) {
  console.error(`one or more screenshots are still at or over ${LIMIT} bytes`);
  process.exit(1);
}
console.log(`all ${manifest.shots.length} screenshots under ${LIMIT} bytes`);
