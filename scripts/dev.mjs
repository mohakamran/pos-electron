// Vite dev server with HMR + bundled preload + Electron, stopped together.
import { spawn } from 'node:child_process';
import electron from 'electron';
import { build, createServer } from 'vite';

await build({ configFile: 'vite.preload.config.mjs', logLevel: 'warn' });
const server = await createServer({ configFile: 'vite.config.mjs' });
await server.listen();

const child = spawn(electron, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, POS_DEV_SERVER_URL: server.resolvedUrls.local[0] },
});
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
