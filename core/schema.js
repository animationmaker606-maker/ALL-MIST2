/**
 * Minimal JSON-Schema subset validator (no dependencies).
 * Supported: type (single or array), enum, properties, required, additionalProperties:false,
 * items, minItems, maxItems, minLength, maxLength, pattern, minimum, maximum, default (via applyDefaults).
 * Unknown keywords are ignored, so schemas supplied by MCP servers do not break validation.
 */

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function matchesType(t, v) {
  switch (t) {
    case 'integer': return Number.isInteger(v);
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    default: return typeOf(v) === t;
  }
}

function walk(schema, value, path, errors) {
  if (!schema || typeof schema !== 'object') return;

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(t, value))) {
      errors.push(`${path}: expected ${types.join('|')}, got ${typeOf(value)}`);
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: must be one of ${JSON.stringify(schema.enum)}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern) {
      let re;
      try { re = new RegExp(schema.pattern); } catch { re = null; }
      if (re && !re.test(value)) errors.push(`${path}: does not match pattern ${schema.pattern}`);
    }
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, i) => walk(schema.items, item, `${path}[${i}]`, errors));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) {
      if (!(key in value)) errors.push(`${path}.${key}: is required`);
    }
    const props = schema.properties || {};
    for (const [key, sub] of Object.entries(props)) {
      if (key in value) walk(sub, value[key], `${path}.${key}`, errors);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!(key in props)) errors.push(`${path}.${key}: unexpected property`);
      }
    }
  }
}

export function validate(schema, value, path = '$') {
  const errors = [];
  walk(schema, value, path, errors);
  return { valid: errors.length === 0, errors };
}

/** Returns a shallow copy of an object value with schema defaults filled in for missing properties. */
export function applyDefaults(schema, value) {
  if (!schema || schema.type !== 'object' || typeOf(value) !== 'object') return value;
  const out = { ...value };
  for (const [key, sub] of Object.entries(schema.properties || {})) {
    if (!(key in out) && sub && sub.default !== undefined) out[key] = sub.default;
  }
  return out;
}
