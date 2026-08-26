'use strict';

import { pick, syntheticId } from './helpers.js';

export function createAnalyticsDomain(faker) {
  const api = {
    eventName() { return pick(faker, 'eventNames', 'event.occurred'); },
    event(options = {}) {
      const user = options.user || faker.auth.user();
      return {
        id: options.id || syntheticId('evt_test', faker.uuid()),
        name: options.name || api.eventName(),
        userId: options.userId || user.id,
        anonymousId: options.anonymousId || syntheticId('anon_test', faker.uuid()),
        occurredAt: options.occurredAt || faker.date.recent(30),
        properties: options.properties || {
          path: `/${faker.internet.slug()}`,
          source: faker.random.choice(['web', 'mobile', 'api']),
          experiment: faker.random.boolean(0.3) ? `exp_${faker.random.string(6)}` : null,
        },
        context: options.context || {
          ip: faker.internet.ipv4(),
          userAgent: faker.internet.userAgent(),
          locale: faker.locale,
        },
        synthetic: true,
      };
    },
    funnel(options = {}) {
      const steps = options.steps || ['landing', 'signup', 'activation', 'conversion'];
      const base = options.startedAt || faker.date.recent(60);
      return {
        id: options.id || syntheticId('funnel_test', faker.uuid()),
        user: options.user || faker.auth.user(),
        steps: steps.map((name, index) => ({
          name,
          completed: index <= (options.completedThrough ?? faker.random.int(0, steps.length)),
          at: new Date(base.getTime() + index * faker.random.int(30_000, 3_600_000)),
        })),
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createAnalyticsDomain;
