// Isolated disposable QA preview. No writes to the commerce database.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { createApp } from '../backend/src/app.js';
import { seed } from '../backend/src/seed.js';
import { localMongoBinary } from './mongo-options.mjs';
import bcrypt from 'bcryptjs';
import { User } from '../backend/src/models.js';
const mongo = await MongoMemoryReplSet.create({
  binary: localMongoBinary,
  replSet: { count: 1, storageEngine: 'wiredTiger' },
});
await mongoose.connect(mongo.getUri());
await seed({
  email: 'preview@9julio.local',
  password: 'Preview-only-9Julio!',
  name: 'Equipo 9 de Julio',
});
await User.create({
  name: 'Mostrador de prueba',
  email: 'mostrador@9julio.local',
  passwordHash: await bcrypt.hash('Preview-only-9Julio!', 12),
  role: 'MOSTRADOR',
});
const server = createApp({
  secret: randomBytes(48).toString('hex'),
  origins: ['http://localhost:5173', 'http://localhost:5174'],
  production: false,
  timezone: 'America/Argentina/Buenos_Aires',
}).listen(5000, '127.0.0.1', () =>
  console.log(
    'Preview aislada lista en 5000. Cuenta temporal: preview@9julio.local / Preview-only-9Julio!',
  ),
);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
