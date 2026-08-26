'use strict';
import DataStudioUser from '#models/DataStudioUser.js';
export default class DataStudioUserFactory {
  static model = DataStudioUser;
  static synthetic = true;
  constructor(faker) { this.faker = faker; }
  async definition({ index = 0, tenant = '000000000000000000000001' } = {}) {
    const email = this.faker?.internet?.email?.() || `data-studio-user-${index + 1}@example.test`;
    return { tenant_id: tenant, email, name: this.faker?.person?.fullName?.() || `Data Studio User ${index + 1}`, status: 'active' };
  }
}
