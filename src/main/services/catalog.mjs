import { AppError } from '../../shared/errors.mjs';

export function catalogService({ store, now }) {
  function changePhoto(actor, productId, action, write) {
    store.transact(() => {
      const at = timestamp();
      if (!store.products.byId(productId)) throw new AppError('NOT_FOUND', 'That product no longer exists.');
      write(at);
      store.audit({ userId: actor.id, action, entity: 'product', entityId: productId, at });
    });
  }

  const timestamp = () => new Date(now()).toISOString();

  return {
    meta: () => ({ categories: store.products.categories(), taxRates: store.products.taxRates() }),
    lookup: ({ code }) => store.products.byCode(code) ?? null,
    search: (query) => store.products.search(query),
    list: () => store.products.list(),
    movements: ({ productId }) => store.products.movements(productId),

    photo: (productId) => store.products.photo(productId),
    setPhoto: (actor, { productId, jpeg }) =>
      changePhoto(actor, productId, 'photo.set', (at) => store.products.setPhoto(productId, jpeg, at)),
    removePhoto: (actor, { productId }) =>
      changePhoto(actor, productId, 'photo.remove', () => store.products.removePhoto(productId)),

    save: (actor, input) =>
      store.transact(() => {
        const at = timestamp();
        const { id, barcodes, ...product } = input;
        const before = id === null ? null : store.products.byId(id);
        if (id !== null && !before) throw new AppError('NOT_FOUND', 'That product no longer exists.');
        let productId = id;
        try {
          if (id === null) productId = store.products.insert(product, at);
          else store.products.update({ ...product, id }, at);
          store.products.replaceBarcodes(productId, barcodes);
        } catch (error) {
          if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
            throw new AppError('CONFLICT', 'Another product already uses that SKU or barcode.');
          }
          if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
            throw new AppError('VALIDATION', 'Choose a valid category and tax rate.');
          }
          throw error;
        }
        store.audit({
          userId: actor.id,
          action: id === null ? 'product.create' : 'product.update',
          entity: 'product',
          entityId: productId,
          detail: { before, after: input },
          at,
        });
        return store.products.byId(productId);
      }),

    adjustStock: (actor, { productId, delta, reason, note }) =>
      store.transact(() => {
        const at = timestamp();
        const product = store.products.byId(productId);
        if (!product) throw new AppError('NOT_FOUND', 'That product no longer exists.');
        const stockQty = store.products.moveStock({ productId, delta, reason, userId: actor.id, note, at });
        if (stockQty === null) {
          throw new AppError('INSUFFICIENT_STOCK', `Only ${product.stockQty} of ${product.name} in stock.`, {
            items: [{ productId, name: product.name, available: product.stockQty }],
          });
        }
        store.audit({
          userId: actor.id,
          action: 'stock.adjust',
          entity: 'product',
          entityId: productId,
          detail: { delta, reason, stockQty },
          at,
        });
        return { productId, stockQty };
      }),
  };
}
