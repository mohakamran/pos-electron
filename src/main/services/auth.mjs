import { AppError } from '../../shared/errors.mjs';
import { hashPin, verifyPin } from '../security/pin.mjs';

export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MS = 60_000;

export function authService({ store, now }) {
  // Checked when the user is unknown, so both paths cost one scrypt.
  const decoy = hashPin('0000');

  return {
    users: () => store.users.listActive(),
    byId: (id) => store.users.byId(id),
    login: ({ userId, pin }) => {
      const at = new Date(now()).toISOString();
      const user = store.users.credentials(userId);
      if (user?.lockedUntil && Date.parse(user.lockedUntil) > now()) {
        throw new AppError('LOCKED_OUT', 'Too many wrong PINs. Try again in a minute.', {
          until: user.lockedUntil,
        });
      }
      const { salt, hash } = user ?? decoy;
      const matches = verifyPin(pin, salt, hash);
      if (!user || !matches) {
        if (user) {
          const failures = user.failedAttempts + 1;
          const locked = failures >= MAX_ATTEMPTS;
          store.transact(() => {
            store.users.setFailures(
              userId,
              locked ? 0 : failures,
              locked ? new Date(now() + LOCKOUT_MS).toISOString() : null,
            );
            store.audit({ userId, action: locked ? 'login.lockout' : 'login.failed', entity: 'user', entityId: userId, at });
          });
        }
        throw new AppError('INVALID_PIN', 'That PIN is not right.');
      }
      store.transact(() => {
        store.users.setFailures(userId, 0, null);
        store.audit({ userId, action: 'login.ok', entity: 'user', entityId: userId, at });
      });
      return store.users.byId(userId);
    },
  };
}
