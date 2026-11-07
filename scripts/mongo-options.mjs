import { fileURLToPath } from 'node:url';
export const localMongoBinary = {
  version: '7.0.14',
  downloadDir: fileURLToPath(new URL('../.local/mongodb-binaries', import.meta.url)),
};
