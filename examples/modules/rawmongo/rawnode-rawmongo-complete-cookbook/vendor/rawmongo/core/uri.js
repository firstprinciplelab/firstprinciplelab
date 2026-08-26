'use strict';

import dns from 'node:dns/promises';
import net from 'node:net';
import { RawMongoConfigurationError } from '../errors.js';

const DEFAULT_PORT = 27017;
const SRV_TXT_OPTIONS = new Set(['authSource', 'replicaSet', 'loadBalanced']);

const OPTION_NAMES = Object.freeze({
  authsource: 'authSource',
  replicaset: 'replicaSet',
  appname: 'appName',
  tls: 'tls',
  ssl: 'tls',
  retryreads: 'retryReads',
  retrywrites: 'retryWrites',
  directconnection: 'directConnection',
  loadbalanced: 'loadBalanced',
  journal: 'journal',
  minpoolsize: 'minPoolSize',
  maxpoolsize: 'maxPoolSize',
  maxconnecting: 'maxConnecting',
  waitqueuetimeoutms: 'waitQueueTimeoutMS',
  maxidletimems: 'maxIdleTimeMS',
  connecttimeoutms: 'connectTimeoutMS',
  serverselectiontimeoutms: 'serverSelectionTimeoutMS',
  sockettimeoutms: 'socketTimeoutMS',
  heartbeatfrequencyms: 'heartbeatFrequencyMS',
  localthresholdms: 'localThresholdMS',
  timeoutms: 'timeoutMS',
  maxstalenessseconds: 'maxStalenessSeconds',
  readpreference: 'readPreference',
  readpreferencetags: 'readPreferenceTags',
  readconcernlevel: 'readConcernLevel',
  w: 'w',
  wtimeoutms: 'wtimeoutMS',
  compressors: 'compressors',
  zlibcompressionlevel: 'zlibCompressionLevel',
  authmechanism: 'authMechanism',
  authmechanismproperties: 'authMechanismProperties',
  srvservicename: 'srvServiceName',
  srvmaxhosts: 'srvMaxHosts',
});

const BOOLEAN_OPTIONS = new Set([
  'tls', 'retryReads', 'retryWrites', 'directConnection', 'loadBalanced', 'journal',
]);

const INTEGER_OPTIONS = new Set([
  'minPoolSize', 'maxPoolSize', 'maxConnecting', 'waitQueueTimeoutMS', 'maxIdleTimeMS',
  'connectTimeoutMS', 'serverSelectionTimeoutMS', 'socketTimeoutMS',
  'heartbeatFrequencyMS', 'localThresholdMS', 'timeoutMS', 'maxStalenessSeconds',
  'wtimeoutMS', 'zlibCompressionLevel', 'srvMaxHosts',
]);

const REPEATABLE_OPTIONS = new Set(['readPreferenceTags']);

function configurationError(message, options = {}) {
  return new RawMongoConfigurationError(message, options);
}

function decode(value, label) {
  try { return decodeURIComponent(value || ''); }
  catch (cause) { throw configurationError(`Invalid percent-encoding in MongoDB ${label}`, { cause }); }
}

function canonicalOptionName(key) {
  return OPTION_NAMES[String(key || '').trim().toLowerCase()] || String(key || '').trim();
}

function parseBoolean(value, name) {
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  throw configurationError(`MongoDB URI option ${name} must be true or false.`);
}

function parseInteger(value, name) {
  if (!/^-?\d+$/.test(String(value).trim())) {
    throw configurationError(`MongoDB URI option ${name} must be an integer.`);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw configurationError(`MongoDB URI option ${name} is outside the safe integer range.`);
  if (name !== 'zlibCompressionLevel' && number < 0) {
    throw configurationError(`MongoDB URI option ${name} must be non-negative.`);
  }
  if (name === 'zlibCompressionLevel' && (number < -1 || number > 9)) {
    throw configurationError('MongoDB URI option zlibCompressionLevel must be between -1 and 9.');
  }
  return number;
}

function parseAuthMechanismProperties(value) {
  const output = Object.create(null);
  if (!value) return output;
  for (const pair of String(value).split(',')) {
    if (!pair) continue;
    const separator = pair.indexOf(':');
    if (separator <= 0) throw configurationError(`Invalid authMechanismProperties entry '${pair}'.`);
    output[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  return output;
}

function parseReadPreferenceTags(value) {
  const tags = Object.create(null);
  if (!value) return tags;
  for (const pair of String(value).split(',')) {
    if (!pair) continue;
    const separator = pair.indexOf(':');
    if (separator <= 0) throw configurationError(`Invalid readPreferenceTags entry '${pair}'.`);
    tags[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  return tags;
}

function coerceOption(name, value) {
  if (BOOLEAN_OPTIONS.has(name)) return parseBoolean(value, name);
  if (INTEGER_OPTIONS.has(name)) return parseInteger(value, name);
  if (name === 'authMechanismProperties') return parseAuthMechanismProperties(value);
  if (name === 'readPreferenceTags') return parseReadPreferenceTags(value);
  if (name === 'compressors') return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
  if (name === 'w') return /^-?\d+$/.test(String(value)) ? Number(value) : String(value);
  return value;
}

function parseQuery(raw, { strict = false, source = 'URI', allowed = null } = {}) {
  const options = Object.create(null);
  const duplicates = [];
  const entries = [];
  if (!raw) return { options, duplicates, entries };

  for (const part of String(raw).split('&')) {
    if (!part) continue;
    const equal = part.indexOf('=');
    const rawKey = equal === -1 ? part : part.slice(0, equal);
    const rawValue = equal === -1 ? '' : part.slice(equal + 1);
    const decodedKey = decode(rawKey.replace(/\+/g, '%20'), `${source} option name`);
    const name = canonicalOptionName(decodedKey);
    const value = decode(rawValue.replace(/\+/g, '%20'), `${source} option ${name}`);

    if (allowed && !allowed.has(name)) {
      throw configurationError(`MongoDB ${source} option '${decodedKey}' is not allowed.`);
    }

    const alreadyPresent = Object.prototype.hasOwnProperty.call(options, name);
    if (alreadyPresent && !REPEATABLE_OPTIONS.has(name)) duplicates.push(name);

    const coerced = coerceOption(name, value);
    if (REPEATABLE_OPTIONS.has(name)) {
      if (!Array.isArray(options[name])) options[name] = [];
      options[name].push(coerced);
    } else {
      options[name] = coerced;
    }
    entries.push(Object.freeze({ name, value: coerced, rawName: decodedKey }));
  }

  if (strict && duplicates.length) {
    throw configurationError(`Duplicate MongoDB ${source} option(s): ${Array.from(new Set(duplicates)).join(', ')}`);
  }
  return { options, duplicates, entries };
}

function normalizeSocketPath(value) {
  const decoded = decode(value, 'Unix domain socket path');
  if (!decoded.startsWith('/') || !decoded.endsWith('.sock')) return null;
  return decoded;
}

function parseHost(entry, defaultPort = DEFAULT_PORT) {
  const value = String(entry || '').trim();
  if (!value) throw configurationError('MongoDB URI contains an empty host.');

  const socketPath = normalizeSocketPath(value);
  if (socketPath) return Object.freeze({ host: socketPath, port: null, address: socketPath, socketPath });

  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end === -1) throw configurationError(`Invalid IPv6 MongoDB host: ${value}`);
    const host = value.slice(1, end);
    if (net.isIP(host) !== 6) throw configurationError(`Invalid IPv6 MongoDB host: ${value}`);
    const suffix = value.slice(end + 1);
    if (suffix && !suffix.startsWith(':')) throw configurationError(`Invalid IPv6 MongoDB host: ${value}`);
    const port = suffix ? Number(suffix.slice(1)) : defaultPort;
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw configurationError(`Invalid MongoDB port in ${value}`);
    return Object.freeze({ host, port, address: `[${host}]:${port}` });
  }

  const colon = value.lastIndexOf(':');
  const hasPort = colon > -1 && value.indexOf(':') === colon;
  const host = hasPort ? value.slice(0, colon) : value;
  const port = hasPort ? Number(value.slice(colon + 1)) : defaultPort;
  if (!host || host.includes('/') || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw configurationError(`Invalid MongoDB host: ${value}`);
  }
  return Object.freeze({ host: host.toLowerCase(), port, address: `${host.toLowerCase()}:${port}` });
}

function validateOptions(options, parsed) {
  if (options.tls === undefined && parsed.isSrv) options.tls = true;
  if (options.directConnection === true && parsed.hosts.length !== 1) {
    throw configurationError('directConnection=true requires exactly one MongoDB host.');
  }
  if (options.directConnection === true && options.loadBalanced === true) {
    throw configurationError('directConnection and loadBalanced cannot both be true.');
  }
  if (options.loadBalanced === true) {
    if (parsed.hosts.length !== 1) throw configurationError('loadBalanced=true requires exactly one host.');
    if (options.replicaSet) throw configurationError('loadBalanced and replicaSet cannot be combined.');
    if (options.directConnection === true) throw configurationError('loadBalanced and directConnection cannot be combined.');
  }
  if (options.minPoolSize != null && options.maxPoolSize != null && options.minPoolSize > options.maxPoolSize) {
    throw configurationError('minPoolSize cannot exceed maxPoolSize.');
  }
  if (options.maxPoolSize === 0) throw configurationError('maxPoolSize must be at least 1.');
  if (options.maxConnecting === 0) throw configurationError('maxConnecting must be at least 1.');
  if (options.readPreference === 'primary' && Array.isArray(options.readPreferenceTags) && options.readPreferenceTags.length) {
    throw configurationError('readPreferenceTags cannot be used with primary read preference.');
  }
  return options;
}

function freezeParsed(parsed) {
  const frozenOptions = Object.freeze({ ...parsed.options });
  const frozenHosts = Object.freeze(parsed.hosts.map((host) => Object.freeze({ ...host })));
  return Object.freeze({
    ...parsed,
    hosts: frozenHosts,
    options: frozenOptions,
    duplicates: Object.freeze([...(parsed.duplicates || [])]),
    optionEntries: Object.freeze([...(parsed.optionEntries || [])]),
  });
}

export function parseMongoUri(uri, options = {}) {
  const input = String(uri || '').trim();
  const match = /^(mongodb(?:\+srv)?:\/\/)([^/?#]*)(?:\/([^?#]*))?(?:\?([^#]*))?(?:#.*)?$/i.exec(input);
  if (!match) throw configurationError('MongoDB URI must start with mongodb:// or mongodb+srv://');

  const scheme = match[1].slice(0, -3).toLowerCase();
  const isSrv = scheme === 'mongodb+srv';
  const authority = match[2];
  const dbName = decode(match[3] || '', 'database name') || 'test';
  const at = authority.lastIndexOf('@');
  const userInfo = at >= 0 ? authority.slice(0, at) : '';
  const hostText = at >= 0 ? authority.slice(at + 1) : authority;
  const separator = userInfo.indexOf(':');
  const username = separator >= 0 ? decode(userInfo.slice(0, separator), 'username') : decode(userInfo, 'username');
  const password = separator >= 0 ? decode(userInfo.slice(separator + 1), 'password') : '';
  const parsedQuery = parseQuery(match[4] || '', { strict: options.strict === true, source: 'URI' });

  if (!hostText) throw configurationError('MongoDB URI must contain at least one host.');
  if (isSrv && hostText.includes(',')) throw configurationError('mongodb+srv URI must contain exactly one hostname.');
  if (isSrv && (hostText.includes(':') || net.isIP(hostText))) {
    throw configurationError('mongodb+srv URI host must be a DNS hostname without a port.');
  }

  const hosts = isSrv
    ? [Object.freeze({ host: hostText.toLowerCase(), port: DEFAULT_PORT, address: `${hostText.toLowerCase()}:${DEFAULT_PORT}`, srv: true })]
    : hostText.split(',').map((entry) => parseHost(entry));

  const mutable = {
    original: input,
    scheme,
    isSrv,
    username,
    password,
    dbName,
    hosts,
    options: { ...parsedQuery.options },
    duplicates: parsedQuery.duplicates,
    optionEntries: parsedQuery.entries,
    srvHost: isSrv ? hostText.toLowerCase() : null,
    srvMinTTL: null,
  };
  validateOptions(mutable.options, mutable);
  return freezeParsed(mutable);
}

function dnsParent(hostname) {
  const labels = String(hostname).toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  return labels.length > 1 ? labels.slice(1).join('.') : labels[0] || '';
}

function validateSrvTarget(seedHost, target) {
  const seed = String(seedHost).toLowerCase().replace(/\.$/, '');
  const candidate = String(target).toLowerCase().replace(/\.$/, '');
  const parent = dnsParent(seed);
  if (!candidate || !parent || (candidate !== parent && !candidate.endsWith(`.${parent}`))) {
    throw configurationError(`SRV target '${candidate}' is outside the parent domain of '${seed}'.`);
  }
  return candidate;
}

function flattenTxt(records) {
  return (records || []).map((parts) => parts.join('')).filter(Boolean).join('&');
}

export async function resolveMongoUri(uri, options = {}) {
  const parsed = typeof uri === 'string' ? parseMongoUri(uri, options) : uri;
  if (!parsed?.isSrv) return parsed;

  const hostname = parsed.srvHost || parsed.hosts[0].host;
  const serviceName = String(parsed.options.srvServiceName || options.srvServiceName || 'mongodb');
  if (!/^[a-z0-9-]+$/i.test(serviceName)) throw configurationError('srvServiceName contains invalid characters.');

  const [records, txtRecords] = await Promise.all([
    dns.resolveSrv(`_${serviceName}._tcp.${hostname}`),
    dns.resolveTxt(hostname).catch((error) => {
      if (['ENODATA', 'ENOTFOUND', 'ESERVFAIL'].includes(error?.code)) return [];
      throw error;
    }),
  ]);
  if (!records.length) throw configurationError(`No SRV records found for ${hostname}`);

  const maxHosts = Number(parsed.options.srvMaxHosts || options.srvMaxHosts || 0);
  let selectedRecords = records.slice();
  if (maxHosts > 0 && selectedRecords.length > maxHosts) {
    // Fisher-Yates keeps selection unbiased while remaining zero-dependency.
    for (let index = selectedRecords.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [selectedRecords[index], selectedRecords[swap]] = [selectedRecords[swap], selectedRecords[index]];
    }
    selectedRecords = selectedRecords.slice(0, maxHosts);
  }

  const hosts = selectedRecords.map((record) => {
    const host = validateSrvTarget(hostname, record.name);
    const port = Number(record.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw configurationError(`Invalid SRV port for ${host}`);
    return Object.freeze({ host, port, address: `${host}:${port}`, priority: record.priority, weight: record.weight, ttl: record.ttl });
  });

  const txtRaw = flattenTxt(txtRecords);
  const txt = parseQuery(txtRaw, { strict: true, source: 'TXT', allowed: SRV_TXT_OPTIONS });
  const mergedOptions = { ...txt.options, ...parsed.options };
  validateOptions(mergedOptions, { ...parsed, hosts });

  const ttlValues = records.map((record) => Number(record.ttl)).filter(Number.isFinite);
  const srvMinTTL = ttlValues.length ? Math.max(60, Math.min(...ttlValues)) : 60;

  return freezeParsed({
    ...parsed,
    hosts,
    options: mergedOptions,
    duplicates: [...parsed.duplicates, ...txt.duplicates],
    optionEntries: [...(parsed.optionEntries || []), ...txt.entries],
    srvMinTTL,
  });
}

export const MongoUri = Object.freeze({ parse: parseMongoUri, resolve: resolveMongoUri });
