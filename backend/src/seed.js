import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { readConfig } from './config.js';
import { usernameSchema, emailSchema, passwordSchema } from './user-input.js';
import { User, Product, Settings, initModels } from './models.js';
export const sampleProducts = [
  {
    name: 'Medialunas de manteca',
    description: 'Doradas, suaves y recién horneadas. El clásico de cada mañana.',
    category: 'Facturas',
    priceCents: 850000,
    unit: 'docena',
    featured: true,
  },
  {
    name: 'Pan de campo',
    description: 'Corteza crocante, miga suave y fermentación lenta.',
    category: 'Panes',
    priceCents: 480000,
    unit: 'unidad',
    featured: true,
  },
  {
    name: 'Chipa',
    description: 'Pequeños bocados de queso para acompañar el mate.',
    category: 'Salados',
    priceCents: 1200000,
    unit: 'kg',
    featured: true,
  },
  {
    name: 'Tarta de frutillas',
    description: 'Crema pastelera, fruta y una base delicada. Consultá disponibilidad.',
    category: 'Confitería',
    priceCents: 2200000,
    unit: 'unidad',
    featured: true,
  },
  {
    name: 'Bizcochitos de grasa',
    description: 'La compañía de tus tardes, hechos todos los días.',
    category: 'Salados',
    priceCents: 680000,
    unit: 'kg',
    featured: false,
  },
  {
    name: 'Pan francés',
    description: 'Nuestro pan de todos los días, recién salido del horno.',
    category: 'Panes',
    priceCents: 320000,
    unit: 'kg',
    featured: false,
  },
];
export async function seed({ email, password, username = 'admin', name = 'Administración' }) {
  username = usernameSchema.parse(username);
  email = emailSchema.parse(email);
  password = passwordSchema.parse(password);
  await initModels();
  if (!(await User.exists({ role: 'ADMIN' })))
    await User.create({
      name,
      email,
      username,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
    });
  if (!(await Settings.exists({ _id: 'store' })))
    await Settings.create({
      businessName: '9 de Julio',
      tagline: 'Lo de todos los días. Hecho con amor.',
      description:
        'Hay aromas que te hacen sentir en casa. Panes, facturas y algo rico para compartir: encontrá tu próximo favorito en nuestra panadería.',
      address: '',
      hours: '',
      phone: '',
      whatsapp: '',
      announcement: 'Catálogo de ejemplo · Consultá precios y disponibilidad',
    });
  if (!(await Product.exists({})))
    await Product.insertMany(sampleProducts.map((p) => ({ ...p, active: true })));
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/src/seed.js')) {
  const config = readConfig();
  try {
    await mongoose.connect(config.mongoUri);
    await seed({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
      username: process.env.ADMIN_USERNAME,
    });
    console.log('Inicialización completa. Los precios cargados son ejemplos.');
  } finally {
    await mongoose.disconnect();
  }
}
