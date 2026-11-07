import mongoose from 'mongoose';
import { readConfig } from './config.js';
import { createApp } from './app.js';
import { initModels, User } from './models.js';
const config = readConfig();
await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
const hello = await mongoose.connection.db.admin().command({ hello: 1 });
if (!hello.setName && hello.msg !== 'isdbgrid')
  throw new Error('MongoDB requiere replica set para garantizar la integridad de caja');
await initModels();
await User.updateMany({ role: 'CAJERO' }, { $set: { role: 'MOSTRADOR' } });
const server = createApp(config).listen(config.port, '127.0.0.1', () =>
  console.log(`API 9 de Julio http://127.0.0.1:${config.port}`),
);
async function shutdown() {
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
