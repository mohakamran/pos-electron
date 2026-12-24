import { priceCart } from '../../../shared/pricing.mjs';

// The transaction UUID lives as long as the cart. Retrying a failed or
// unanswered checkout reuses it, which is what makes a double charge impossible.
export const newCart = () => ({ txnUuid: crypto.randomUUID(), lines: [], selected: null });

export const quantityOf = (cart, productId) =>
  cart.lines.reduce((sum, line) => sum + (line.product.id === productId ? line.qty : 0), 0);

export function cartReducer(cart, action) {
  switch (action.type) {
    case 'add': {
      const match = cart.lines.find((l) => l.product.id === action.product.id && !l.discount);
      if (match) {
        return {
          ...cart,
          selected: match.key,
          lines: cart.lines.map((l) => (l === match ? { ...l, qty: l.qty + action.qty } : l)),
        };
      }
      const line = { key: action.key, product: action.product, qty: action.qty, discount: null };
      return { ...cart, selected: line.key, lines: [...cart.lines, line] };
    }
    case 'setQty':
      return { ...cart, lines: cart.lines.map((l) => (l.key === action.key ? { ...l, qty: action.qty } : l)) };
    case 'setDiscount':
      return {
        ...cart,
        lines: cart.lines.map((l) => (l.key === action.key ? { ...l, discount: action.discount } : l)),
      };
    case 'remove': {
      const index = cart.lines.findIndex((l) => l.key === action.key);
      const lines = cart.lines.filter((l) => l.key !== action.key);
      return { ...cart, lines, selected: (lines[index] ?? lines.at(-1))?.key ?? null };
    }
    case 'select':
      return { ...cart, selected: action.key };
    case 'moveSelection': {
      if (cart.lines.length === 0) return cart;
      const index = cart.lines.findIndex((l) => l.key === cart.selected);
      const next = Math.min(Math.max(index + action.by, 0), cart.lines.length - 1);
      return { ...cart, selected: cart.lines[next].key };
    }
    case 'refresh': {
      const lines = cart.lines.flatMap((l) => {
        const product = action.products.get(l.product.id);
        return product ? [{ ...l, product }] : [];
      });
      return { ...cart, lines };
    }
    case 'reset':
      return newCart();
    default:
      throw new Error(`Unknown cart action ${action.type}`);
  }
}

export const priceOf = (cart) =>
  priceCart(
    cart.lines.map((l) => ({
      key: l.key,
      unitPriceMinor: l.product.priceMinor,
      taxRateBps: l.product.taxRateBps,
      qty: l.qty,
      discount: l.discount,
    })),
  );
