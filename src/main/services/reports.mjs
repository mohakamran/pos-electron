import { mulDiv } from '../../shared/money.mjs';

function localMidnight(ms, dayOffset) {
  const date = new Date(ms);
  // Calendar arithmetic, so days with a clock change still work.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset);
}

export function reportsService({ store, now }) {
  function figures(from, to) {
    const totals = store.reports.totals({ from: from.toISOString(), to: to.toISOString() });
    const averageMinor = totals.orders > 0 ? mulDiv(Math.max(totals.salesMinor, 0), 1, totals.orders) : 0;
    return { netMinor: totals.netMinor, orders: totals.orders, items: totals.items, averageMinor };
  }

  return {
    /** Today so far, against yesterday up to the same time of day. */
    dashboard: () => {
      const current = now();
      const today = localMidnight(current, 0);
      const yesterday = localMidnight(current, -1);
      const end = new Date(current + 1);
      const sameTimeYesterday = new Date(yesterday.getTime() + (end - today));
      return {
        today: figures(today, end),
        yesterday: figures(yesterday, sameTimeYesterday),
        topProducts: store.reports.topProducts({ from: today.toISOString(), to: end.toISOString() }),
      };
    },
  };
}
