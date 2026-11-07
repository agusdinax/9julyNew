import { useState } from 'react';
import type { Product } from '@9julio/ui';
import BakeryArt from './BakeryArt';

export default function ProductGallery({ product }: { product: Product }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState('');
  const images = product.images || [];
  const current = index % (images.length || 1);
  const image = images[current];
  return (
    <div
      className={`product-art art-${product.category}`}
      role="group"
      aria-label={`Fotos de ${product.name}`}
    >
      {image && failed !== image ? (
        <img
          className="product-photo"
          src={`/api/public/products/${product._id}/images/${image}`}
          alt={`${product.name}, foto ${current + 1} de ${images.length}`}
          loading="lazy"
          decoding="async"
          width="600"
          height="420"
          onError={() => setFailed(image)}
        />
      ) : (
        <BakeryArt kind={product.category} />
      )}
      {product.featured && <span className="product-label">De nuestros favoritos</span>}
      {images.length > 1 && (
        <div className="gallery-controls">
          <button
            type="button"
            aria-label={`Foto anterior de ${product.name}`}
            onClick={() => setIndex((current + images.length - 1) % images.length)}
          >
            ‹
          </button>
          <span aria-live="polite">
            {current + 1} / {images.length}
          </span>
          <button
            type="button"
            aria-label={`Foto siguiente de ${product.name}`}
            onClick={() => setIndex((current + 1) % images.length)}
          >
            ›
          </button>
        </div>
      )}
    </div>
  );
}
