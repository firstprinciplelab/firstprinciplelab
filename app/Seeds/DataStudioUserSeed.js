'use strict';
import DataStudioUserFactory from '#app/Factories/DataStudioUserFactory.js';
export default class DataStudioUserSeed {
  static id = 'data-studio-users';
  static environment = Object.freeze(['development','testing']);
  static idempotent = true;
  static maxRecords = 10000;
  static async run({ app, count = 10, tenant = '000000000000000000000001' } = {}) {
    return await app.dataStudio().factoriesBridge.persist(DataStudioUserFactory, { count, tenant, model: DataStudioUserFactory.model });
  }
}
