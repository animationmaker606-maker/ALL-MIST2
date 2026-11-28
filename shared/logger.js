import { redact } from './secrets.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

/** Small leveled logger that redacts credential-looking strings. */
export function createLogger({ level = 'info', sink = console } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const emit = (lvl, args) => {
    if (LEVELS[lvl] < threshold) return;
    const line = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    const fn = lvl === 'error' ? sink.error : lvl === 'warn' ? sink.warn : sink.log;
    fn.call(sink, `${new Date().toISOString()} [${lvl}] ${redact(line)}`);
  };
  return {
    debug: (...a) => emit('debug', a),
    info: (...a) => emit('info', a),
    warn: (...a) => emit('warn', a),
    error: (...a) => emit('error', a)
  };
}

export const silentLogger = createLogger({ level: 'silent' });
