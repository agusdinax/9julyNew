// Compress before uploading, so a phone photo never travels at its original size.
export async function optimizeProductImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Elegí imágenes JPG, PNG o WebP.');
  if (file.size > 20 * 1024 * 1024)
    throw new Error('Cada foto original debe pesar menos de 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Tu navegador no pudo preparar la imagen.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.65, 0.5, 0.35]) {
      const url = canvas.toDataURL('image/webp', quality);
      if (url.startsWith('data:image/webp;') && url.length <= 333350) return url;
    }
    throw new Error('No se pudo reducir la foto a 250 KB. Probá una imagen más simple.');
  } finally {
    bitmap.close();
  }
}
