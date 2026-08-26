'use strict';

/**
 * RawMongo desired-state schema for the Users collection.
 *
 * This file is trusted application code. It is used by mongo:schema:validate,
 * mongo:schema:plan, and mongo:schema:sync. Historical migrations must remain
 * self-contained and should not import this mutable desired-state file.
 */
export const id = "users";
export const name = "Users";
export const collection = "Users";
export const connection = null;
export const database = null;

export function define(blueprint) {
  blueprint.index({
    created_at: -1
  }, {
    name: "Users_created_at"
  });
  blueprint.index({
    updated_at: -1
  }, {
    name: "Users_updated_at"
  });
  return blueprint;
}

export default Object.freeze({
  id,
  name,
  collection,
  connection,
  database,
  define,
});
