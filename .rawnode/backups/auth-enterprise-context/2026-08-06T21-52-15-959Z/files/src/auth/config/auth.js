'use strict';

export default {
  defaults: {
    guard: process.env.AUTH_GUARD || 'web',
    provider: process.env.AUTH_PROVIDER || 'users',
  },

  guards: {
    web: {
      driver: 'session',
      provider: 'users',
      remember: true,
      rememberTtl: process.env.AUTH_REMEMBER_TTL || '30d',
      destroySessionOnLogout: false,
    },

    api: {
      driver: 'token',
      provider: 'users',
      repository: true,
      header: 'authorization',
      bearerPrefix: 'Bearer ',
    },

    jwt: {
      driver: 'jwt',
      provider: 'users',
      lookupUser: process.env.AUTH_JWT_LOOKUP_USER === 'true',
      secret: process.env.JWT_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
      verify: {
        algorithms: ['HS256', 'RS256', 'ES256'],
        issuer: process.env.JWT_ISSUER || undefined,
        audience: process.env.JWT_AUDIENCE || undefined,
        nonBlocking: true,
      },
    },
  },

  providers: {
    users: {
      driver: process.env.AUTH_USER_PROVIDER || 'mongo',
      collection: process.env.AUTH_USERS_COLLECTION || 'users',
      idField: process.env.AUTH_USER_ID_FIELD || '_id',
      passwordField: process.env.AUTH_PASSWORD_FIELD || 'password',
      objectId: process.env.AUTH_MONGO_OBJECT_ID !== 'false',
      rememberTokenField: 'remember_token',
      apiTokenHashField: 'api_token_hash',
      users: [],
    },
  },

  hashing: {
    secret: process.env.AUTH_TOKEN_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
    tokenHash: 'hmac-sha256',
    tokenEncoding: 'hex',
    cost: Number(process.env.AUTH_SCRYPT_N || 16384),
    blockSize: Number(process.env.AUTH_SCRYPT_R || 8),
    parallelization: Number(process.env.AUTH_SCRYPT_P || 1),
    keyLen: Number(process.env.AUTH_SCRYPT_KEYLEN || 64),
    pepper: process.env.AUTH_PASSWORD_PEPPER || '',
  },

  tokens: {
    collection: process.env.AUTH_TOKENS_COLLECTION || 'auth_tokens',
    prefix: process.env.AUTH_TOKEN_PREFIX || 'rn_pat_',
    ttl: process.env.AUTH_TOKEN_TTL || '30d',
  },

  remember: {
    collection: process.env.AUTH_REMEMBER_COLLECTION || 'auth_remember_tokens',
    cookie: process.env.AUTH_REMEMBER_COOKIE || 'rawnode_remember',
    ttl: process.env.AUTH_REMEMBER_TTL || '30d',
  },

  limiter: {
    maxAttempts: Number(process.env.AUTH_LOGIN_MAX_ATTEMPTS || 5),
    decay: process.env.AUTH_LOGIN_DECAY || '60s',
    prefix: 'auth:login:',
  },

  mfa: {
    issuer: process.env.APP_NAME || 'RawNode',
    recoveryCodeCount: 8,
    totp: { step: 30, digits: 6, window: 1 },
  },

  metrics: {
    enabled: process.env.AUTH_METRICS !== 'false',
    prefix: 'rawnode_auth',
  },

  audit: {
    enabled: process.env.AUTH_AUDIT !== 'false',
  },

  tenancy: {
    enabled: process.env.AUTH_TENANCY === 'true',
  },
};
