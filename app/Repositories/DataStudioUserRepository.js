'use strict';
import { TenantMongoRepository } from '#rawmongo';
import DataStudioUser from '#models/DataStudioUser.js';
export default class DataStudioUserRepository extends TenantMongoRepository {
  constructor(options = {}) { super(DataStudioUser, options); }
  async active(options = {}) { return await this.query().where('status','active').get(options); }
}
