# Security

What protects the register, where it lives, and what checks it.

| Control | Where | Checked by |
| --- | --- | --- |
| `contextIsolation`, `sandbox`, `webSecurity` on, `nodeIntegration` off | `main/window.mjs` | unit, e2e |
| CSP with no `unsafe-inline` or `unsafe-eval`, in dev too | `security/policy.mjs`, `vite.config.mjs` | unit, e2e |
| Bridge exposes a fixed list of methods, never `ipcRenderer` | `preload/preload.mjs` | e2e |
| Only the main window's top frame on the app's own origin may call IPC | `security/policy.mjs` | unit |
| Every channel needs a schema and an access rule, or the app will not start | `ipc/registry.mjs` | unit |
| Roles enforced in main, and the user is re-read on every call | `ipc/handlers.mjs` | unit, e2e |
| Unexpected errors reach the renderer only as `INTERNAL` | `ipc/registry.mjs` | unit |
| Navigation, new windows, webviews and permissions denied | `security/harden.mjs` | e2e (navigation) |
| External links: `https:` and allow-listed hosts only | `security/policy.mjs` | unit |
| PINs: scrypt, per-user salt, constant-time compare, one-minute lockout after five failures | `security/pin.mjs`, `services/auth.mjs` | unit |
| Constant SQL text with bound values | ESLint rule | lint, unit |
| Electron fuses: no run-as-Node, no `NODE_OPTIONS`, no inspector, asar integrity | `electron-builder.yml` | packaged app |

**`preload.mjs` ships as CommonJS.** Electron cannot load an ESM preload in a sandboxed renderer, so the build bundles it to `dist/preload/preload.cjs`. Keeping the sandbox matters more than the file extension.

Known limits:
- The database is not encrypted. Anyone who can read the user's files can read it, and a 4-digit PIN hash can be brute-forced offline. Turn on FileVault or BitLocker, and see [Encrypting the database](database.md#encrypting-the-database).
- There is no automatic backup and no screen for managing users.
- The register does not lock itself when idle.
