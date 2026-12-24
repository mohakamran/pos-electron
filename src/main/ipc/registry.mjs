import { AppError } from '../../shared/errors.mjs';
import { CHANNELS } from '../../shared/channels.mjs';
import { schemas } from '../../shared/schemas/index.mjs';

const ACCESS_LEVELS = ['public', 'user', 'manager'];

function toFailure(error, log) {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message, ...(error.details && { details: error.details }) };
  }
  if (error?.code === 'SQLITE_BUSY') {
    return { code: 'DB_BUSY', message: 'The register is busy. Try again.' };
  }
  // Anything unexpected is logged here and reaches the renderer only as INTERNAL.
  log(error);
  return { code: 'INTERNAL', message: 'Something went wrong. Nothing was saved.' };
}

/**
 * Registers every channel behind the same pipeline:
 *   trusted sender -> signed-in role -> Zod schema -> handler -> result envelope
 *
 * `handlers` maps channel -> { access, run(actor, payload) }.
 */
export function registerIpc({ ipcMain, handlers, isTrustedSender, session, log = console.error }) {
  for (const channel of Object.keys(handlers)) {
    if (!CHANNELS.includes(channel)) throw new Error(`Handler for undeclared channel ${channel}`);
  }
  for (const channel of CHANNELS) {
    const { access, run } = handlers[channel] ?? {};
    const schema = schemas[channel];
    if (!run || !schema || !ACCESS_LEVELS.includes(access)) {
      throw new Error(`Channel ${channel} needs a handler, a schema and an access rule`);
    }

    ipcMain.handle(channel, async (event, payload) => {
      try {
        if (!isTrustedSender(event)) throw new AppError('FORBIDDEN_SENDER', 'Request refused.');

        const actor = session.user();
        if (access !== 'public' && !actor) throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');
        if (access === 'manager' && actor.role !== 'manager') {
          throw new AppError('FORBIDDEN', 'A manager needs to do this.');
        }

        const parsed = schema.safeParse(payload);
        if (!parsed.success) {
          throw new AppError('VALIDATION', parsed.error.issues[0].message, {
            issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
          });
        }
        return { ok: true, data: (await run(actor, parsed.data)) ?? null };
      } catch (error) {
        return { ok: false, error: toFailure(error, log) };
      }
    });
  }
}
