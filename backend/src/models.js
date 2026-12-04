import mongoose from 'mongoose';
import { roles, sectors, accessSections } from './permissions.js';
const { Schema, model } = mongoose;
const options = { timestamps: true, versionKey: false };
const ref = (type) => ({ type: Schema.Types.ObjectId, ref: type });
const userSchema = new Schema(
  {
    name: String,
    username: { type: String, unique: true, sparse: true, trim: true, lowercase: true },
    email: { type: String, trim: true, lowercase: true },
    passwordHash: { type: String, select: false },
    sessionVersion: { type: Number, default: 0 },
    role: { type: String, required: true },
    permissions: { type: [String], enum: accessSections, default: undefined },
    zones: { type: [String], enum: roles, default: undefined },
    active: { type: Boolean, default: true },
  },
  options,
);
userSchema.index({ email: 1 }, { unique: true, sparse: true, name: 'email_optional_unique' });
export const User = model('User', userSchema);
export const AccessRole = model(
  'AccessRole',
  new Schema(
    {
      _id: String,
      name: { type: String, required: true },
      nameKey: { type: String, required: true, unique: true },
      deleted: { type: Boolean, default: false },
      revision: { type: Number, default: 0 },
      permissions: { type: [String], enum: accessSections, default: [] },
      zones: { type: [String], enum: roles, default: [] },
    },
    options,
  ),
);
export const Product = model(
  'Product',
  new Schema(
    {
      name: String,
      description: String,
      category: String,
      priceCents: Number,
      unit: { type: String, enum: ['unidad', 'docena', 'kg'] },
      active: Boolean,
      webVisible: { type: Boolean, default: true },
      featured: Boolean,
      deleted: { type: Boolean, default: false, select: false },
      images: [{ type: Schema.Types.ObjectId, ref: 'ProductImage' }],
    },
    options,
  ),
);
export const ProductImage = model(
  'ProductImage',
  new Schema(
    {
      productId: { ...ref('Product'), index: true },
      data: { type: Buffer, select: false },
      width: Number,
      height: Number,
      bytes: Number,
    },
    options,
  ),
);
export const Settings = model(
  'Settings',
  new Schema(
    {
      _id: { type: String, default: 'store' },
      businessName: String,
      tagline: String,
      description: String,
      address: String,
      hours: String,
      phone: String,
      whatsapp: String,
      announcement: String,
      paymentMethods: {
        type: [
          {
            _id: false,
            code: String,
            label: String,
            active: Boolean,
            deleted: Boolean,
            discountEnabled: Boolean,
            discountPercent: Number,
            discountPedidosYa: Boolean,
          },
        ],
        default: undefined,
      },
      expenseCategories: {
        type: [{ _id: false, code: String, label: String, active: Boolean, deleted: Boolean }],
        default: undefined,
      },
    },
    options,
  ),
);
const lineSchema = new Schema(
  {
    productId: ref('Product'),
    name: String,
    unit: String,
    quantity: Number,
    priceCents: Number,
    totalCents: Number,
  },
  { _id: false },
);
const cashSchema = new Schema(
  {
    register: { type: String, default: 'main' },
    businessDate: String,
    status: { type: String, enum: ['OPEN', 'CLOSED'] },
    openedBy: ref('User'),
    closedBy: ref('User'),
    openedAt: Date,
    closedAt: Date,
    openingCents: Number,
    countedCents: Number,
    expectedCents: Number,
    differenceCents: Number,
    salesTotalCents: Number,
    cashSalesCents: Number,
    cardSalesCents: Number,
    transferSalesCents: Number,
    salesCount: Number,
    closingReceipt: Schema.Types.Mixed,
    expenseTotalCents: Number,
    cashExpenseCents: Number,
    cardExpenseCents: Number,
    transferExpenseCents: Number,
    note: String,
    revision: { type: Number, default: 0 },
  },
  options,
);
cashSchema.index({ register: 1 }, { unique: true, partialFilterExpression: { status: 'OPEN' } });
export const CashSession = model('CashSession', cashSchema);
const saleSchema = new Schema(
  {
    cashSessionId: ref('CashSession'),
    createdBy: ref('User'),
    orderId: ref('Order'),
    idempotencyKey: { type: String, unique: true },
    requestHash: String,
    description: { type: String, default: '' },
    revision: { type: Number, default: 0 },
    updatedBy: ref('User'),
    items: [lineSchema],
    totalCents: Number,
    paymentMethod: String,
    subtotalCents: Number,
    discountPercent: Number,
    discountCents: Number,
    salesChannel: { type: String, enum: ['LOCAL', 'PEDIDOS_YA'] },
  },
  options,
);
saleSchema.index({ cashSessionId: 1, createdAt: -1 });
saleSchema.index({ createdAt: -1 });
saleSchema.index(
  { orderId: 1 },
  { unique: true, partialFilterExpression: { orderId: { $type: 'objectId' } } },
);
export const Sale = model('Sale', saleSchema);
const expenseSchema = new Schema(
  {
    revision: { type: Number, default: 0 },
    updatedBy: ref('User'),
    cashSessionId: ref('CashSession'),
    createdBy: ref('User'),
    idempotencyKey: { type: String, unique: true },
    requestHash: String,
    category: String,
    businessDate: String,
    description: String,
    amountCents: Number,
    paymentMethod: String,
  },
  options,
);
expenseSchema.index({ cashSessionId: 1, createdAt: -1 });
expenseSchema.index({ businessDate: 1 });
export const Expense = model('Expense', expenseSchema);
export const Order = model(
  'Order',
  new Schema(
    {
      customerName: String,
      phone: String,
      note: String,
      items: [lineSchema],
      totalCents: Number,
      status: { type: String, default: 'PENDING' },
      paid: { type: Boolean, default: false },
    },
    options,
  ),
);
export const Inquiry = model(
  'Inquiry',
  new Schema(
    {
      customerName: String,
      phone: String,
      message: String,
      status: { type: String, default: 'NEW' },
    },
    options,
  ),
);
const productionSchema = new Schema(
  {
    scheduledDate: { type: String, default: null },
    sector: { type: String, enum: sectors, required: true },
    customerName: String,
    product: String,
    description: String,
    quantity: Number,
    unit: { type: String, enum: ['unidad', 'docena', 'kg'], default: 'unidad' },
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
    },
    createdBy: ref('User'),
    sourceRole: String,
    history: [{ status: String, actorName: String, at: Date }],
  },
  options,
);
productionSchema.index({ sector: 1, createdAt: -1 });
export const ProductionOrder = model('ProductionOrder', productionSchema);
const supplierOrderSchema = new Schema(
  {
    sector: { type: String, enum: roles, required: true },
    supplier: String,
    product: String,
    quantity: Number,
    unit: String,
    description: String,
    priority: { type: Number, enum: [0, 1, 2], default: 0 },
    status: {
      type: String,
      enum: ['PENDING', 'ORDERED', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
    },
    createdBy: ref('User'),
    createdByName: String,
    history: [{ status: String, actorName: String, at: Date }],
  },
  options,
);
supplierOrderSchema.index({ sector: 1, status: 1, priority: -1, createdAt: -1 });
export const SupplierOrder = model('SupplierOrder', supplierOrderSchema);
export const WeeklyMenu = model(
  'WeeklyMenu',
  new Schema(
    {
      weekStart: { type: String, unique: true, required: true },
      published: { type: Boolean, default: false },
      revision: { type: Number, default: 0 },
      days: [
        {
          _id: false,
          date: String,
          closed: Boolean,
          closedLabel: String,
          sandwiches: String,
          caloric: String,
          light: String,
        },
      ],
      vegetarian: String,
      salads: String,
      notes: String,
      updatedBy: ref('User'),
    },
    options,
  ),
);
export const Audit = model(
  'Audit',
  new Schema(
    { actorId: ref('User'), action: String, targetId: String, details: Schema.Types.Mixed },
    options,
  ),
);
export async function initModels() {
  // Build the replacement before removing the legacy index that disallows missing emails.
  await User.init();
  const indexes = await User.collection.indexes();
  if (indexes.some((index) => index.name === 'email_1')) await User.collection.dropIndex('email_1');
  await Promise.all(
    [
      User,
      AccessRole,
      Product,
      ProductImage,
      Settings,
      CashSession,
      Sale,
      Expense,
      Order,
      ProductionOrder,
      SupplierOrder,
      WeeklyMenu,
      Inquiry,
      Audit,
    ].map((m) => m.init()),
  );
}
