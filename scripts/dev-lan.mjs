import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
dotenv.config({ path: fileURLToPath(new URL('../backend/.env', import.meta.url)), quiet: true });
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((entry) => entry && entry.family === 'IPv4' && !entry.internal)
  .map((entry) => entry.address);
const origins = new Set([
  ...(process.env.CORS_ORIGINS || '').split(',').filter(Boolean),
  ...['localhost', '127.0.0.1', ...addresses].flatMap((host) =>
    [5173, 5174].map((port) => `http://${host}:${port}`),
  ),
]);
console.log('Web: http://localhost:5173 · Panel: http://localhost:5174');
for (const address of addresses) {
  console.log(`Red: http://${address}:5173 · Panel: http://${address}:5174`);
}
const child = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL('../node_modules/concurrently/dist/bin/concurrently.js', import.meta.url),
    ),
    '-k',
    '-n',
    'API,WEB,PANEL',
    'npm run dev -w backend',
    'npm run dev -w frontend -- --host 0.0.0.0',
    'npm run dev -w panel -- --host 0.0.0.0',
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, CORS_ORIGINS: [...origins].join(',') } },
);
child.on('exit', (code) => {
  process.exitCode = code || 0;
});
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
