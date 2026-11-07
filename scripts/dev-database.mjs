// Optional local development database. Real MongoDB replica set, persistent files.
// Never use this helper in production. Stop with Ctrl+C; do not run with Docker on 27017.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { localMongoBinary } from './mongo-options.mjs';
const dbPath = resolve('.local/mongo');
mkdirSync(dbPath, { recursive: true });
const mongo = await MongoMemoryReplSet.create({
  binary: localMongoBinary,
  instanceOpts: [{ port: 27017, dbPath }],
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
});
console.log('MongoDB local: mongodb://127.0.0.1:27017/nuevejulio?replicaSet=rs0');
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await mongo.stop({ doCleanup: false });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
