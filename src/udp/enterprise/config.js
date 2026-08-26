const PROFILES = Object.freeze({
  compat: Object.freeze({
    strictConfiguration: false,
    requireHandshakeSecret: false,
    allowV1Fallback: true,
    failOnPlaceholderSecret: false,
  }),
  production: Object.freeze({
    strictConfiguration: true,
    requireHandshakeSecret: true,
    allowV1Fallback: true,
    failOnPlaceholderSecret: true,
  }),
  strict: Object.freeze({
    strictConfiguration: true,
    requireHandshakeSecret: true,
    allowV1Fallback: false,
    failOnPlaceholderSecret: true,
  }),
});

const PLACEHOLDERS = new Set(['change-me', 'changeme', 'secret', 'default', 'password']);

export function normalizeEnterpriseOptions(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('options must be an object');
  }
  const profileName = input.profile ?? 'compat';
  const profile = PROFILES[profileName];
  if (!profile) throw new TypeError(`Unknown UDP profile: ${profileName}`);

  const handshake = input.handshake && typeof input.handshake === 'object'
    ? { ...input.handshake }
    : {};
  if (input.handshakeSecret !== undefined && handshake.secret === undefined) {
    handshake.secret = input.handshakeSecret;
  }
  if (input.cookieSecret !== undefined && handshake.secret === undefined) {
    handshake.secret = input.cookieSecret;
  }
  const secret = handshake.secret;
  if (profile.requireHandshakeSecret && (typeof secret !== 'string' || secret.length < 16)) {
    throw new TypeError(`${profileName} profile requires a handshake secret of at least 16 characters`);
  }
  if (profile.failOnPlaceholderSecret && PLACEHOLDERS.has(String(secret).toLowerCase())) {
    throw new TypeError(`${profileName} profile rejects placeholder handshake secrets`);
  }

  const normalized = {
    ...input,
    profile: profileName,
    strictConfiguration: input.strictConfiguration ?? profile.strictConfiguration,
    allowV1Fallback: input.allowV1Fallback ?? profile.allowV1Fallback,
    handshake: {
      mode: handshake.mode ?? (profile.requireHandshakeSecret ? 'required' : 'compat'),
      bindPort: handshake.bindPort ?? true,
      ...handshake,
    },
  };
  delete normalized.handshakeSecret;
  delete normalized.cookieSecret;
  return deepFreeze(normalized);
}

export function getEnterpriseProfile(name) {
  const profile = PROFILES[name];
  if (!profile) throw new TypeError(`Unknown UDP profile: ${name}`);
  return profile;
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}
