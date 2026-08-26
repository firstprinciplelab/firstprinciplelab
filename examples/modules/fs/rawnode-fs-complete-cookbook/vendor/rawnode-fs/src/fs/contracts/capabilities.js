'use strict';

import { RNFSCapabilityError, readOnly } from '../errors.js';

export const StorageCapability = Object.freeze({
  READ: 'read',
  RANGE_READ: 'range.read',
  WRITE: 'write',
  APPEND: 'append',
  REMOVE: 'remove',
  MKDIR: 'mkdir',
  STAT: 'stat',
  EXISTS: 'exists',
  LIST: 'list',
  PRESIGN: 'presign',
  COPY: 'copy',
  MOVE: 'move',
  MULTIPART: 'multipart',
  MULTIPART_CREATE: 'multipart.create',
  MULTIPART_UPLOAD_PART: 'multipart.uploadPart',
  MULTIPART_COMPLETE: 'multipart.complete',
  MULTIPART_ABORT: 'multipart.abort',
  CONDITIONAL_READ: 'conditional.read',
  CONDITIONAL_WRITE: 'conditional.write',
  NATIVE_METADATA: 'metadata.native',
  NATIVE_ACL: 'acl.native',
  CHECKSUM: 'checksum',
  SERVER_COPY: 'copy.serverSide',
  ATOMIC_REPLACE: 'atomic.replace',
  ATOMIC_MOVE: 'atomic.move',
});

const MULTIPART_CHILDREN = Object.freeze([
  StorageCapability.MULTIPART_CREATE,
  StorageCapability.MULTIPART_UPLOAD_PART,
  StorageCapability.MULTIPART_COMPLETE,
  StorageCapability.MULTIPART_ABORT,
]);
const LEGACY_ALIASES = Object.freeze({
  range: StorageCapability.RANGE_READ,
  rangeRead: StorageCapability.RANGE_READ,
  multipartCreate: StorageCapability.MULTIPART_CREATE,
  uploadPart: StorageCapability.MULTIPART_UPLOAD_PART,
  completeMultipart: StorageCapability.MULTIPART_COMPLETE,
  abortMultipart: StorageCapability.MULTIPART_ABORT,
  serverCopy: StorageCapability.SERVER_COPY,
  atomicReplace: StorageCapability.ATOMIC_REPLACE,
  atomicMove: StorageCapability.ATOMIC_MOVE,
});

export function normalizeCapability(value) {
  const capability = String(value || '').trim();
  return LEGACY_ALIASES[capability] || capability;
}

export function normalizeCapabilities(values = []) {
  const output = new Set();
  for (const value of values instanceof Set ? values : (Array.isArray(values) ? values : [values])) {
    const capability = normalizeCapability(value);
    if (!capability) continue;
    output.add(capability);
    if (capability === StorageCapability.MULTIPART) for (const child of MULTIPART_CHILDREN) output.add(child);
  }
  if (MULTIPART_CHILDREN.every((capability) => output.has(capability))) output.add(StorageCapability.MULTIPART);
  return output;
}

export class ReadonlyCapabilitySet extends Set {
  constructor(values = []) {
    super();
    this._locked = false;
    for (const value of normalizeCapabilities(values)) Set.prototype.add.call(this, value);
    this._locked = true;
    Object.freeze(this);
  }
  add(value) { if (this._locked) throw new TypeError('Driver capability set is immutable'); return super.add(value); }
  delete() { if (this._locked) throw new TypeError('Driver capability set is immutable'); return false; }
  clear() { if (this._locked) throw new TypeError('Driver capability set is immutable'); }
}

export function normalizeCapabilityDetails(capabilities, details = {}, defaults = {}) {
  const output = {};
  for (const capability of normalizeCapabilities(capabilities)) {
    const alias = Object.keys(LEGACY_ALIASES).find((key) => LEGACY_ALIASES[key] === capability);
    const supplied = details[capability] || details[alias] || {};
    const shorthand = descriptorShorthand(details, capability);
    output[capability] = Object.freeze({
      supported: true,
      implementation: supplied.implementation || shorthand.implementation || defaults.implementation || 'native',
      consistency: supplied.consistency || shorthand.consistency || defaults.consistency || 'driver-defined',
      atomicity: supplied.atomicity || shorthand.atomicity || defaults.atomicity || 'none',
      range: supplied.range || shorthand.range || null,
      cursor: supplied.cursor || shorthand.cursor || null,
      checksum: supplied.checksum || shorthand.checksum || null,
      sizeLimit: supplied.sizeLimit ?? shorthand.sizeLimit ?? defaults.sizeLimit ?? null,
      conditional: supplied.conditional || shorthand.conditional || null,
      notes: supplied.notes || shorthand.notes || null,
    });
  }
  return Object.freeze(output);
}

function descriptorShorthand(details, capability) {
  const atomicity = typeof details.atomicity === 'string'
    ? details.atomicity
    : details.atomicity?.[capability]
      ?? details.atomicity?.[capability.split('.').at(-1)]
      ?? null;
  const consistency = typeof details.consistency === 'string'
    ? details.consistency
    : details.consistency?.[capability] ?? null;
  const range = capability === StorageCapability.RANGE_READ ? details.range || null : null;
  const cursor = capability === StorageCapability.LIST
    ? (details.cursor?.list ?? details.cursor ?? null)
    : null;
  const conditional = capability === StorageCapability.CONDITIONAL_READ
    || capability === StorageCapability.CONDITIONAL_WRITE
    ? details.conditional || null
    : null;
  const multipart = capability === StorageCapability.MULTIPART
    || MULTIPART_CHILDREN.includes(capability)
    ? details.multipart || null
    : null;
  return {
    implementation: details.implementation || null,
    consistency,
    atomicity,
    range,
    cursor,
    checksum: details.checksum || null,
    sizeLimit: details.sizeLimit ?? null,
    conditional,
    notes: details.notes || multipart?.notes || null,
  };
}

export function capabilitySnapshot(driver) {
  const capabilities = [...normalizeCapabilities(driver?.capabilities || [])].sort();
  const details = driver?.capabilityDetails || normalizeCapabilityDetails(capabilities);
  return Object.freeze({
    contractVersion: driver?.capabilityContractVersion || DRIVER_CAPABILITY_CONTRACT_VERSION,
    driver: driver?.name || driver?.constructor?.name || 'UnknownDriver',
    readOnly: driver?.readOnly === true,
    capabilities: Object.freeze(capabilities),
    details,
  });
}

export function driverSupports(driver, capability) {
  const normalized = normalizeCapability(capability);
  if (!normalized) return true;
  if (!driver) return false;
  if (typeof driver.supports === 'function') return driver.supports(normalized);
  return normalizeCapabilities(driver.capabilities || []).has(normalized);
}

export function assertDriverCapability(driver, capability, context = {}) {
  const normalized = normalizeCapability(capability);
  if (!normalized) return true;
  if (driver?.readOnly === true && isMutationCapability(normalized)) {
    throw readOnly(`${driver.name || driver.constructor?.name || 'Filesystem'} mount is read-only`, {
      capability: normalized,
      mount: context.mount || null,
      driver: driver.name || driver.constructor?.name || null,
    });
  }
  if (!driverSupports(driver, normalized)) {
    throw new RNFSCapabilityError(
      `Filesystem driver '${driver?.name || driver?.constructor?.name || 'unknown'}' does not support '${normalized}'.`,
      {
        details: {
          capability: normalized,
          mount: context.mount || null,
          driver: driver?.name || driver?.constructor?.name || null,
          supported: [...normalizeCapabilities(driver?.capabilities || [])].sort(),
        },
      },
    );
  }
  return true;
}

export function isMutationCapability(capability) {
  const normalized = normalizeCapability(capability);
  return MUTATION_CAPABILITIES.has(normalized);
}

const MUTATION_CAPABILITIES = new Set([
  StorageCapability.WRITE,
  StorageCapability.APPEND,
  StorageCapability.REMOVE,
  StorageCapability.MKDIR,
  StorageCapability.COPY,
  StorageCapability.MOVE,
  StorageCapability.MULTIPART,
  ...MULTIPART_CHILDREN,
  StorageCapability.CONDITIONAL_WRITE,
  StorageCapability.NATIVE_ACL,
]);

export const DRIVER_CAPABILITY_CONTRACT_VERSION = 1;
