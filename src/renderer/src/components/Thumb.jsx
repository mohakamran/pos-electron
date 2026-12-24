/** Product photo, or its icon until a manager adds one. */
export function Thumb({ product, className = 'thumb' }) {
  return (
    <span className={className} aria-hidden="true">
      {product.photoVersion ? (
        <img src={`app://pos/photos/${product.id}?v=${encodeURIComponent(product.photoVersion)}`} alt="" draggable={false} />
      ) : (
        product.icon
      )}
    </span>
  );
}
