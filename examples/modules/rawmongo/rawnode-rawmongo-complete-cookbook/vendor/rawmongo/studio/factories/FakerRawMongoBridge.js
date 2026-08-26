'use strict';
import { resolveService } from '../support/index.js';
export class FakerRawMongoBridge {
  constructor(options = {}) { this.app = options.app || null; this.registry = options.registry || null; this.faker = options.faker || null; }
  fakerInstance() { return this.faker || resolveService(this.app, ['faker','faker.manager'], null); }
  async preview(factoryInput, options = {}) {
    const factory = typeof factoryInput === 'string' ? this.registry?.require(factoryInput) : factoryInput; const count = Math.max(1, Math.min(Number(options.count || 1), Number(options.max || 1000))); const faker = this.fakerInstance(); const output = [];
    for (let index = 0; index < count; index++) output.push(await makeOne(factory, faker, { ...options, index }));
    return Object.freeze(output);
  }
  async persist(factoryInput, options = {}) { const records = await this.preview(factoryInput, options); const factory = typeof factoryInput === 'string' ? this.registry?.require(factoryInput) : factoryInput; const model = options.model || factory?.model || null; if (!model) return Object.freeze({ ok: true, persisted: false, records }); if (typeof model.createMany === 'function') return await model.createMany(records, options); if (typeof model.insertMany === 'function') return await model.insertMany(records, options); if (typeof model.create === 'function') { const values = []; for (const record of records) values.push(await model.create(record, options)); return values; } throw new Error('Factory model does not expose create/createMany/insertMany.'); }
}
async function makeOne(factory, faker, context) { if (typeof factory === 'function') { try { const instance = new factory(faker); if (typeof instance.make === 'function') return await instance.make(context); if (typeof instance.definition === 'function') return await instance.definition(context); } catch {} return await factory(faker, context); } if (typeof factory?.make === 'function') return await factory.make(context); if (typeof factory?.definition === 'function') return await factory.definition(context); if (typeof factory === 'object') return { ...factory }; throw new TypeError('Unsupported factory.'); }
export default FakerRawMongoBridge;
