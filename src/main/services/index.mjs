import { authService } from './auth.mjs';
import { catalogService } from './catalog.mjs';
import { reportsService } from './reports.mjs';
import { salesService } from './sales.mjs';
import { shiftsService } from './shifts.mjs';

export function createServices({ store, now = () => Date.now() }) {
  const shifts = shiftsService({ store, now });
  return {
    auth: authService({ store, now }),
    catalog: catalogService({ store, now }),
    reports: reportsService({ store, now }),
    shifts,
    sales: salesService({ store, shifts, now }),
  };
}
