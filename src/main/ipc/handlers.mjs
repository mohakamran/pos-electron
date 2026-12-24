/** Channel -> access rule and implementation. Reviewing this file reviews who can do what. */
export function createHandlers({ services, session, receipts, photos }) {
  const { auth, catalog, reports, sales, shifts } = services;
  return {
    'auth.users': { access: 'public', run: () => auth.users() },
    'auth.current': { access: 'public', run: () => session.user() },
    'auth.login': {
      access: 'public',
      run: (_actor, input) => {
        const user = auth.login(input);
        session.start(user.id);
        return user;
      },
    },
    'auth.logout': { access: 'public', run: () => session.end() },

    'catalog.meta': { access: 'user', run: () => catalog.meta() },
    'catalog.lookup': { access: 'user', run: (_actor, input) => catalog.lookup(input) },
    'catalog.search': { access: 'user', run: (_actor, input) => catalog.search(input) },
    'catalog.list': { access: 'user', run: () => catalog.list() },
    'catalog.movements': { access: 'user', run: (_actor, input) => catalog.movements(input) },
    'catalog.save': { access: 'manager', run: catalog.save },
    'catalog.adjustStock': { access: 'manager', run: catalog.adjustStock },
    'catalog.choosePhoto': { access: 'manager', run: photos.choose },
    'catalog.removePhoto': { access: 'manager', run: catalog.removePhoto },

    'sales.checkout': { access: 'user', run: sales.checkout },
    'sales.list': { access: 'user', run: (_actor, input) => sales.list(input) },
    'sales.get': { access: 'user', run: (_actor, input) => sales.get(input) },
    'sales.quoteRefund': { access: 'manager', run: (_actor, input) => sales.quoteRefund(input) },
    'sales.refund': { access: 'manager', run: sales.refund },
    'sales.void': { access: 'manager', run: sales.void },

    'shifts.current': { access: 'user', run: () => shifts.current() },
    'shifts.open': { access: 'user', run: shifts.open },
    'shifts.close': { access: 'user', run: shifts.close },

    'reports.dashboard': { access: 'user', run: () => reports.dashboard() },

    'receipts.print': { access: 'user', run: (_actor, { saleId }) => receipts.print(sales.get({ saleId })) },
    'receipts.exportPdf': {
      access: 'user',
      run: (_actor, { saleId }) => receipts.exportPdf(sales.get({ saleId })),
    },
  };
}

/** Holds only the user id; the user is re-read per call so deactivation is immediate. */
export function createSession(findUser) {
  let userId = null;
  return {
    start: (id) => { userId = id; },
    end: () => { userId = null; },
    user: () => (userId === null ? null : (findUser(userId) ?? null)),
  };
}
