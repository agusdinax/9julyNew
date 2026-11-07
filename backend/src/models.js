import mongoose from 'mongoose';
import { roles, sectors } from './permissions.js';
const { Schema, model } = mongoose;
const options = { timestamps: true, versionKey: false };
const ref = (type) => ({ type: Schema.Types.ObjectId, ref: type });
const userSchema = new Schema(
  {
    name: String,
    email: { type: String, unique: true },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: [...roles, 'CAJERO'] },
    active: { type: Boolean, default: true },
  },
  options,
);
export const User = model('User', userSchema);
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
    paymentMethod: { type: String, enum: ['CASH', 'CARD', 'TRANSFER'] },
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
    cashSessionId: ref('CashSession'),
    createdBy: ref('User'),
    idempotencyKey: { type: String, unique: true },
    requestHash: String,
    category: {
      type: String,
      enum: ['DAILY', 'SUPPLIER', 'SERVICES', 'SALARY', 'RENT', 'TAX', 'MAINTENANCE', 'OTHER'],
    },
    businessDate: String,
    description: String,
    amountCents: Number,
    paymentMethod: { type: String, enum: ['CASH', 'CARD', 'TRANSFER'] },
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
export const Audit = model(
  'Audit',
  new Schema(
    { actorId: ref('User'), action: String, targetId: String, details: Schema.Types.Mixed },
    options,
  ),
);
export async function initModels() {
  await Promise.all(
    [
      User,
      Product,
      ProductImage,
      Settings,
      CashSession,
      Sale,
      Expense,
      Order,
      ProductionOrder,
      SupplierOrder,
      Inquiry,
      Audit,
    ].map((m) => m.init()),
  );
}
