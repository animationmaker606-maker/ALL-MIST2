/** Application error with a stable machine-readable code. */
export class AMError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AMError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const HTTP_STATUS = {
  INVALID_INPUT: 400,
  INVALID_PATH: 400,
  INVALID_JSON: 400,
  PERMISSION_DENIED: 403,
  PATH_OUTSIDE_WORKSPACE: 403,
  FORBIDDEN: 403,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  TOOL_NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  NO_PROVIDER: 503,
  ALL_PROVIDERS_FAILED: 502
};

export function httpStatusFor(err) {
  return (err && HTTP_STATUS[err.code]) || 500;
}

/** Serialisable error object that never includes a stack trace. */
export function toErrorObject(err) {
  if (err instanceof AMError) {
    return { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) };
  }
  return { code: 'INTERNAL', message: err && err.message ? String(err.message) : 'Unknown error' };
}
