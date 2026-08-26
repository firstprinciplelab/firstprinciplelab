import data from './data.js';

const en = Object.freeze({
  locale: 'en',
  fallback: null,
  version: '2.0.0',
  source: 'RawNode curated synthetic dataset',
  syntheticOnly: true,
  data: Object.freeze({
    ...data,
    streetNames: Object.freeze([
      'Main Street', 'Oak Avenue', 'Pine Road', 'Maple Drive', 'Cedar Lane',
      'Market Street', 'Broadway', 'Sunset Boulevard', 'Lakeview Drive', 'Highland Avenue'
    ]),
    postalCodePattern: '#####',
    countryCode: 'US',
    phoneCountryCode: '+1',
    tlds: Object.freeze(['com', 'net', 'org', 'io', 'dev', 'app']),
    protocols: Object.freeze(['https']),
    roles: Object.freeze(['user', 'editor', 'manager', 'admin', 'support']),
    permissions: Object.freeze([
      'users.read', 'users.write', 'posts.read', 'posts.write', 'billing.read',
      'billing.write', 'reports.read', 'settings.write'
    ]),
    productAdjectives: Object.freeze([
      'Essential', 'Premium', 'Compact', 'Smart', 'Modern', 'Durable', 'Classic', 'Portable'
    ]),
    productNouns: Object.freeze([
      'Notebook', 'Backpack', 'Headphones', 'Lamp', 'Bottle', 'Keyboard', 'Chair', 'Camera'
    ]),
    colors: Object.freeze(['black', 'white', 'silver', 'blue', 'green', 'red', 'gold', 'gray']),
    eventNames: Object.freeze([
      'user.signed_up', 'user.logged_in', 'page.viewed', 'cart.updated',
      'checkout.started', 'order.completed', 'subscription.renewed'
    ])
  })
});

export default en;
