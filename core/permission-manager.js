import { AMError } from './errors.js';

export const KNOWN_PERMISSIONS = ['fs.read', 'fs.write', 'network', 'exec', 'mcp'];
const MODES = ['allow', 'ask', 'deny'];

/**
 * Policy per permission: allow | ask | deny.
 * - allow: always permitted.
 * - ask:   denied until the operator grants it for the current server session (UI or API).
 * - deny:  never permitted, cannot be granted.
 * Grants live in memory only; restarting the server resets them.
 */
export class PermissionManager {
  #policy;
  #grants = new Set();

  constructor(config = {}) {
    this.config = config;
    this.#policy = {};
    for (const p of KNOWN_PERMISSIONS) {
      const mode = config.policy?.[p] ?? 'deny';
      if (!MODES.includes(mode)) throw new AMError('CONFIG_INVALID', `Invalid policy mode for ${p}: ${mode}`);
      this.#policy[p] = mode;
    }
  }

  static isKnown(p) { return KNOWN_PERMISSIONS.includes(p); }

  mode(permission) {
    if (!PermissionManager.isKnown(permission)) throw new AMError('INVALID_INPUT', `Unknown permission: ${permission}`);
    return this.#policy[permission];
  }

  check(permission) {
    const mode = this.mode(permission);
    if (mode === 'allow') return { allowed: true, mode };
    if (mode === 'deny') return { allowed: false, mode, reason: `${permission} is denied by policy` };
    if (this.#grants.has(permission)) return { allowed: true, mode, granted: true };
    return { allowed: false, mode, reason: `${permission} requires approval (grant it in Settings > Permissions)` };
  }

  /** Throws PERMISSION_DENIED if any listed permission is not currently allowed. */
  require(permissions = [], meta = {}) {
    const missing = [];
    const reasons = [];
    for (const p of permissions) {
      const r = this.check(p);
      if (!r.allowed) { missing.push(p); reasons.push(r.reason); }
    }
    if (missing.length) {
      throw new AMError('PERMISSION_DENIED', reasons.join('; '), { missing, ...meta });
    }
  }

  grant(permission) {
    if (this.mode(permission) === 'deny') throw new AMError('PERMISSION_DENIED', `${permission} is denied by policy and cannot be granted`);
    this.#grants.add(permission);
  }

  revoke(permission) {
    this.mode(permission);
    this.#grants.delete(permission);
  }

  list() {
    return KNOWN_PERMISSIONS.map((p) => ({ permission: p, ...this.check(p), policy: this.#policy[p] }));
  }
}
