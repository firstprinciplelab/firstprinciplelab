'use strict';

export async function resolveDatabase(database) {
  if (!database) return null;
  if (typeof database.listCollections === 'function' || typeof database.collection === 'function') return database;
  if (typeof database.db === 'function') return await database.db();
  return database.database || database.raw || database;
}

export async function collectionNames(database) {
  const resolved = await resolveDatabase(database);
  if (!resolved) return [];
  if (typeof resolved.listCollections === 'function') {
    const cursor = resolved.listCollections({}, { nameOnly: true });
    const rows = typeof cursor?.toArray === 'function' ? await cursor.toArray() : [];
    return rows.map((row) => row.name).filter(Boolean);
  }
  if (typeof resolved.collections === 'function') {
    return (await resolved.collections())
      .map((row) => row.collectionName || row.name)
      .filter(Boolean);
  }
  if (typeof resolved.listCollectionNames === 'function') return resolved.listCollectionNames();
  return [];
}
