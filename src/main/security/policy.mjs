// Pure security decisions, kept free of Electron imports so they can be tested.

export const APP_SCHEME = 'app';
export const APP_ORIGIN = 'app://pos';

const EXTERNAL_HOSTS = new Set(['www.electronjs.org', 'www.sqlite.org']);

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Custom schemes have an opaque URL.origin in Node, so compare scheme and host. */
export function originOf(url) {
  const parsed = parse(url);
  return parsed && `${parsed.protocol}//${parsed.host}`;
}

export function isAllowedExternalUrl(url) {
  const parsed = parse(url);
  return Boolean(
    parsed && parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
    !parsed.port && EXTERNAL_HOSTS.has(parsed.hostname),
  );
}

/** Only the main window's own top frame, still on our origin, may call IPC. */
export function isTrustedSender(event, mainWebContents, origin) {
  const frame = event.senderFrame;
  return Boolean(
    frame && mainWebContents && event.sender === mainWebContents &&
    frame === mainWebContents.mainFrame && originOf(frame.url) === origin,
  );
}
