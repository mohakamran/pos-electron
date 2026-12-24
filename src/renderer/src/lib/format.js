const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' });

export const formatDateTime = (iso) => dateTime.format(new Date(iso));
export const formatTime = (iso) => time.format(new Date(iso));

export const METHOD_LABEL = { cash: 'Cash', card: 'Card', qr: 'QR / IC' };
export const KIND_LABEL = { sale: 'Sale', refund: 'Refund', void: 'Void' };
