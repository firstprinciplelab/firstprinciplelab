export class QueryBuilder {
  constructor(model) {
    this.model = model;
    this.criteria = {};
    this.options = {};
  }

  /**
   * Add a generic "where" clause.
   * Usage: where('id', 1) or where('age', '>', 18)
   */
  where(field, operator, value) {
    if (value === undefined) {
      value = operator;
      operator = '=';
    }

    if (operator === '=') {
      this.criteria[field] = value;
    } else {
      // Map standard SQL-like operators to Mongo
      const map = {
        '>': '$gt',
        '>=': '$gte',
        '<': '$lt',
        '<=': '$lte',
        '!=': '$ne'
      };
      
      if (!this.criteria[field]) this.criteria[field] = {};
      
      if (map[operator]) {
        this.criteria[field][map[operator]] = value;
      }
    }
    
    return this;
  }

  limit(count) {
    this.options.limit = count;
    return this;
  }

  skip(count) {
    this.options.skip = count;
    return this;
  }

  orderBy(field, direction = 'asc') {
    if (!this.options.sort) this.options.sort = {};
    this.options.sort[field] = direction === 'asc' ? 1 : -1;
    return this;
  }

  /**
   * Execute Query: Get First Result
   */
  async first() {
    const rawCollection = this.model.getRawCollection();
    const doc = await rawCollection.findOne(this.criteria, this.options);
    return doc ? this.model.newFromBuilder(doc) : null;
  }

  /**
   * Execute Query: Get All Results
   */
  async get() {
    const rawCollection = this.model.getRawCollection();
    const cursor = rawCollection.find(this.criteria, this.options);
    
    // Convert cursor to array (standard mongo driver behavior)
    const docs = await cursor.toArray();
    
    return docs.map(doc => this.model.newFromBuilder(doc));
  }
}