import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { app, protocol, shell } from 'electron';
import { APP_SCHEME, CSP, isAllowedExternalUrl } from './policy.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** Must run before app.whenReady(). */
export function registerAppScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Serves the built renderer and product photos from app://pos/, so no file: privileges are needed. */
export function serveApp({ root, loadPhoto }) {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    const photo = /^\/photos\/(\d{1,15})$/.exec(url.pathname);
    if (url.host === 'pos' && request.method === 'GET' && photo) {
      const jpeg = loadPhoto(Number(photo[1]));
      return jpeg
        ? new Response(jpeg, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' } })
        : new Response('Not found', { status: 404 });
    }
    const path = resolve(root, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
    const type = MIME[extname(path)];
    if (url.host !== 'pos' || request.method !== 'GET' || !type || !path.startsWith(root + sep)) {
      return new Response('Not found', { status: 404 });
    }
    try {
      return new Response(await readFile(path), {
        headers: {
          'Content-Type': type,
          'Content-Security-Policy': CSP,
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

/** Applies to every window and session the app ever creates. */
export function lockDownWebContents() {
  app.on('session-created', (session) => {
    session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
  });
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-frame-navigate', (event) => event.preventDefault());
    contents.on('will-redirect', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
  });
}
