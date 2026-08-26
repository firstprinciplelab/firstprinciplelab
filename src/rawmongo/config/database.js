'use strict';

// config/database.js
// Connection identity and credentials live here. RawMongo runtime policy lives
// in config/rawmongo.js so transport behavior can evolve without changing the
// application-facing database contract.

function string(name, fallback = undefined) {
  const value = process.env[name];
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function integer(name, fallback, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value < min || value > max) return fallback;
  return value;
}

function boolean(name, fallback = undefined) {
  const value = string(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}

const uri = string('MONGO_URI')
  || string('MONGO_URL')
  || string('MONGODB_URI')
  || string('DATABASE_URL')
  || string('DB_URI');

const mongodb = Object.freeze(compact({
  driver: 'mongodb',
  enabled: boolean('MONGO_ENABLED', true),
  required: boolean('MONGO_REQUIRED', true),

  // A URI wins when supplied. Otherwise MongoServiceProvider builds one from
  // host/port/database and passes credentials as protected client options.
  uri,
  host: uri ? undefined : string('DB_HOST', '127.0.0.1'),
  port: uri ? undefined : integer('DB_PORT', 27017, { min: 1, max: 65_535 }),
  database: string('DB_NAME', 'rawnode'),

  username: string('DB_USER'),
  password: string('DB_PASSWORD'),
  authSource: string('MONGO_AUTH_SOURCE'),
  authMechanism: string('MONGO_AUTH_MECHANISM'),

  replicaSet: string('MONGO_REPLICA_SET'),
  directConnection: boolean('MONGO_DIRECT_CONNECTION'),
  loadBalanced: boolean('MONGO_LOAD_BALANCED'),
}));

export default Object.freeze({
  default: string('DB_CONNECTION', 'mongodb'),
  connections: Object.freeze({
    mongodb,

    // Named connections are additive. Example:
    // analytics: {
    //   driver: 'mongodb',
    //   uri: process.env.MONGO_ANALYTICS_URI,
    //   database: process.env.MONGO_ANALYTICS_DATABASE || 'analytics',
    //   required: false,
    //   eagerConnect: false,
    // },
  }),
});
