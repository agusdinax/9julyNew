import { z } from 'zod';
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9._-]+$/, 'Usá letras sin acentos, números, punto, guion o guion bajo');
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(254)
  .or(z.literal(''))
  .optional()
  .transform((value) => value || undefined);
export const passwordSchema = z
  .string()
  .min(4)
  .max(72)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Máximo 72 bytes UTF-8');
