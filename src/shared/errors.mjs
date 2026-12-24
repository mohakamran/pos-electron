// Every code the renderer can receive. `message` is safe to show an operator.
export const ERROR_CODES = Object.freeze([
  'VALIDATION',
  'FORBIDDEN_SENDER',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'INVALID_PIN',
  'LOCKED_OUT',
  'NOT_FOUND',
  'CONFLICT',
  'NO_OPEN_SHIFT',
  'SHIFT_ALREADY_OPEN',
  'INSUFFICIENT_STOCK',
  'TOTAL_CHANGED',
  'PAYMENT_MISMATCH',
  'IDEMPOTENCY_CONFLICT',
  'NOT_REFUNDABLE',
  'INSUFFICIENT_DRAWER_CASH',
  'DB_BUSY',
  'INTERNAL',
]);

export class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    if (!ERROR_CODES.includes(code)) throw new TypeError(`Unknown error code: ${code}`);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}
