import sharp from 'sharp';
import { Product, ProductImage } from '../models.js';
import { HttpError, id } from '../lib.js';

// Decode/re-encode before opening the database transaction; never trust a MIME label.
export async function prepareImages(images) {
  if (images === undefined) return undefined;
  const result = [];
  for (const value of images) {
    if (/^[a-f\d]{24}$/i.test(value)) {
      result.push({ id: value.toLowerCase() });
      continue;
    }
    const match = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) throw new HttpError(400, 'Formato de imagen inválido. Usá JPG, PNG o WebP.');
    try {
      const source = Buffer.from(match[1], 'base64');
      if (source.length > 300000) throw new Error('size');
      const pipeline = sharp(source, { limitInputPixels: 16000000, failOn: 'warning' });
      const metadata = await pipeline.metadata();
      if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages || 1) > 1)
        throw new Error('format');
      let output;
      for (const quality of [78, 65, 50, 35]) {
        output = await pipeline
          .clone()
          .rotate()
          .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
          .webp({ quality })
          .toBuffer({ resolveWithObject: true });
        if (output.data.length <= 250000) break;
      }
      if (output.data.length > 250000) throw new Error('size');
      result.push({
        data: output.data,
        width: output.info.width,
        height: output.info.height,
        bytes: output.data.length,
      });
    } catch {
      throw new HttpError(
        400,
        'No se pudo procesar la foto. Elegí otra imagen (máximo optimizado: 250 KB).',
      );
    }
  }
  const ids = result.filter((image) => image.id).map((image) => image.id);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'No repitas la misma imagen');
  return result;
}

export async function saveImages(product, prepared, session) {
  if (prepared === undefined) return;
  const previous = product.images.map(String);
  const next = [];
  for (const image of prepared) {
    if (image.id) {
      if (!previous.includes(image.id))
        throw new HttpError(400, 'La imagen no pertenece a este producto');
      next.push(image.id);
    } else {
      const [saved] = await ProductImage.create([{ ...image, productId: product._id }], {
        session,
      });
      next.push(saved._id);
    }
  }
  await ProductImage.deleteMany({ productId: product._id, _id: { $nin: next } }).session(session);
  product.images = next;
}

export const serveImage = (publicAccess) => async (req, res) => {
  id.parse(req.params.id);
  id.parse(req.params.imageId);
  const product = await Product.exists({
    _id: req.params.id,
    images: req.params.imageId,
    deleted: { $ne: true },
    ...(publicAccess ? { active: true, webVisible: { $ne: false } } : {}),
  });
  if (!product) throw new HttpError(404, 'Imagen inexistente');
  const image = await ProductImage.findOne({
    _id: req.params.imageId,
    productId: req.params.id,
  }).select('+data');
  if (!image) throw new HttpError(404, 'Imagen inexistente');
  res.set('Cache-Control', publicAccess ? 'public, max-age=3600' : 'private, max-age=3600');
  res.set('ETag', `"${image._id}"`);
  res.type('image/webp').send(image.data);
};
