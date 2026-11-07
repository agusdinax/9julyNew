import 'dotenv/config';
export function readConfig(env = process.env) {
  const secret = env.JWT_SECRET || '';
  if (secret.length < 32 || secret.startsWith('replace-'))
    throw new Error('Configurar JWT_SECRET aleatorio de al menos 32 caracteres');
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI es obligatorio');
  const timezone = env.BUSINESS_TIMEZONE || 'America/Argentina/Buenos_Aires';
  new Intl.DateTimeFormat('es-AR', { timeZone: timezone }).format();
  return {
    secret,
    mongoUri: env.MONGODB_URI,
    port: Number(env.PORT || 5000),
    production: env.NODE_ENV === 'production',
    timezone,
    origins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174')
      .split(',')
      .map((x) => x.trim()),
  };
}
