'use strict';

let runtime = null;
let loadError = null;

try {
  runtime = await import('#rawmongo');
} catch (error) {
  loadError = error;
}

export function rawMongoAvailable() {
  return !!runtime?.Mongo;
}

export function requireRawMongo() {
  if (runtime?.Mongo) return runtime.Mongo;
  const error = new Error('RawNode Editor RawMongo repositories require the RawNode "#rawmongo" import alias or an application-provided repository binding.');
  error.name = 'EditorStorageUnavailableError';
  error.code = 'EDITOR_RAWMONGO_UNAVAILABLE';
  error.cause = loadError || undefined;
  throw error;
}

export function rawMongoLoadError() {
  return loadError;
}
