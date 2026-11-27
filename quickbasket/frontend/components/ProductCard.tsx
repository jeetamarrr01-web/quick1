import type { Product } from '@/types/catalog';

type ProductCardProps = {
  product: Product;
  quantity: number;
  onAdd: () => void;
  onRemove: () => void;
};

export function ProductCard({ product, quantity, onAdd, onRemove }: ProductCardProps) {
  const available = product.inStock !== false;
  const imageUrl = /^https?:\/\//i.test(product.image || '');

  return (
    <article className="product">
      <div className="product-image">
        {product.badge && <span className="badge">{product.badge}</span>}
        <span aria-hidden={!imageUrl}>
          {imageUrl
            ? <img src={product.image} alt={product.name} loading="lazy" decoding="async" />
            : product.image || '🛒'}
        </span>
      </div>
      <div className="product-info">
        <small>{product.unit}</small>
        <h3>{product.name}</h3>
        {!available && <p className="stock-status">Currently unavailable</p>}
        <div className="price-row">
          <div>
            <b>₹{product.price}</b>
            {product.mrp && product.mrp > product.price && <del>₹{product.mrp}</del>}
          </div>
          {quantity > 0 ? (
            <div className="quantity" aria-label={`${quantity} ${product.name} in cart`}>
              <button type="button" onClick={onRemove} aria-label={`Remove one ${product.name}`}>−</button>
              <b>{quantity}</b>
              <button type="button" onClick={onAdd} aria-label={`Add one ${product.name}`}>+</button>
            </div>
          ) : (
            <button className="add" type="button" onClick={onAdd} disabled={!available}>
              {available ? 'ADD +' : 'SOLD OUT'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
