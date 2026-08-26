'use strict';

// scripts/seed-learn-courses.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const { Mongo } = await import('#rawmongo');
const { default: LearnCourse } = await import('../app/Models/LearnCourse.js');

function mongoUri() {
  if (process.env.MONGO_URI || process.env.MONGODB_URI) {
    return process.env.MONGO_URI || process.env.MONGODB_URI;
  }

  const host = process.env.DB_HOST || '127.0.0.1';
  const port = process.env.DB_PORT || '27017';
  const database = process.env.DB_NAME || 'rawnode';
  const user = process.env.DB_USER || '';
  const password = process.env.DB_PASSWORD || '';
  const credentials = user
    ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
    : '';

  return `mongodb://${credentials}${host}:${port}/${database}`;
}

const now = new Date();
const demoMetrics =
  process.argv.includes('--demo-metrics') ||
  ['1', 'true', 'yes', 'on'].includes(
    String(process.env.LEARN_SEED_DEMO_METRICS || '')
      .trim()
      .toLowerCase(),
  );

const courses = [
  {
    title: 'RawNode Fundamentals',
    slug: 'rawnode-fundamentals',
    summary: 'Build your first structured RawNode application with routes, controllers, providers, configuration, RNV views, and production conventions.',
    description: 'A complete introduction to RawNode as Node.js Extended. Learn the application lifecycle, dependency injection, routing, controllers, configuration, views, validation, and the relationship between primitive modules and the batteries-included framework.',
    category: 'fundamentals',
    level: 'beginner',
    format: 'hybrid',
    tags: ['foundation', 'mvc', 'routing', 'controllers', 'views'],
    icon: 'tabler-brand-nodejs',
    accent: '#69b957',
    duration_minutes: 360,
    lesson_count: 24,
    project_count: 2,
    rating_average: 4.9,
    rating_count: 428,
    enrollment_count: 1920,
    featured: true,
    free: true,
    certificate: true,
    learning_path: 'backend-developer',
    outcomes: [
      'Understand RawNode’s primitive-first and full-framework adoption modes.',
      'Bootstrap an application and trace the complete request lifecycle.',
      'Build routes, controllers, providers, middleware, and RNV views.',
      'Prepare a RawNode application for testing and production deployment.',
    ],
    prerequisites: ['Modern JavaScript fundamentals', 'Basic Node.js experience'],
    curriculum: [
      { order: 1, title: 'Node.js Extended', lessons: [
        { type: 'article', title: 'What RawNode is', duration: '12 min' },
        { type: 'video', title: 'Primitive-first and framework modes', duration: '18 min' },
        { type: 'project', title: 'Create the course application', duration: '35 min' },
      ]},
      { order: 2, title: 'Application Architecture', lessons: [
        { type: 'article', title: 'The application lifecycle', duration: '20 min' },
        { type: 'article', title: 'Service container and providers', duration: '25 min' },
        { type: 'project', title: 'Build a controller-driven feature', duration: '45 min' },
      ]},
    ],
  },
  {
    title: 'Build an Enterprise RawNode API',
    slug: 'enterprise-rawnode-api',
    summary: 'Design a production API with structured controllers, validation, authentication, access policies, rate limits, observability, and tests.',
    description: 'Build and harden a complete backend API using RawNode HTTP, Validator, Auth, Access, RawMongo, Cache, Events, Logger, and the test module.',
    category: 'backend',
    level: 'intermediate',
    format: 'project',
    tags: ['api', 'http', 'validation', 'auth', 'access', 'testing'],
    icon: 'tabler-api',
    accent: '#9bcfff',
    duration_minutes: 540,
    lesson_count: 31,
    project_count: 4,
    rating_average: 4.8,
    rating_count: 311,
    enrollment_count: 1280,
    featured: true,
    free: true,
    certificate: true,
    learning_path: 'backend-developer',
    outcomes: [
      'Design versioned and maintainable API boundaries.',
      'Apply authentication, authorization, validation, and rate limits.',
      'Add structured logging, metrics, health checks, and error handling.',
      'Verify the API with integration and contract tests.',
    ],
    prerequisites: ['RawNode Fundamentals or equivalent experience'],
    curriculum: [
      { order: 1, title: 'API Architecture', lessons: [
        { type: 'article', title: 'Routes, resources, and controllers', duration: '25 min' },
        { type: 'project', title: 'Build the API foundation', duration: '60 min' },
      ]},
      { order: 2, title: 'Security and Operations', lessons: [
        { type: 'video', title: 'Auth and Access boundaries', duration: '32 min' },
        { type: 'project', title: 'Add observability and tests', duration: '75 min' },
      ]},
    ],
  },
  {
    title: 'RawMongo: From First Query to Production',
    slug: 'rawmongo-from-zero-to-production',
    summary: 'Master RawMongo’s driver, shell facade, query builder, models, transactions, migrations, GridFS, and operational diagnostics.',
    description: 'A complete RawMongo course spanning native-driver control, mongosh ergonomics, fluent application queries, domain models, relationships, sessions, migrations, GridFS, metrics, and production hardening.',
    category: 'database',
    level: 'intermediate',
    format: 'hybrid',
    tags: ['rawmongo', 'mongodb', 'orm', 'transactions', 'gridfs'],
    icon: 'tabler-database',
    accent: '#78d1bd',
    duration_minutes: 720,
    lesson_count: 42,
    project_count: 5,
    rating_average: 4.9,
    rating_count: 387,
    enrollment_count: 1540,
    featured: true,
    free: true,
    certificate: true,
    learning_path: 'backend-developer',
    outcomes: [
      'Choose correctly between shell, driver, builder, and model APIs.',
      'Design models, relationships, indexes, and migrations.',
      'Implement transactions, change streams, and GridFS workflows.',
      'Operate RawMongo with health, diagnostics, metrics, and runbooks.',
    ],
    prerequisites: ['JavaScript async/await', 'Basic MongoDB concepts'],
    curriculum: [
      { order: 1, title: 'Progressive Access', lessons: [
        { type: 'article', title: 'One layer, multiple levels of control', duration: '20 min' },
        { type: 'project', title: 'Build the same query four ways', duration: '40 min' },
      ]},
      { order: 2, title: 'Production Data Systems', lessons: [
        { type: 'video', title: 'Transactions and delivery safety', duration: '38 min' },
        { type: 'project', title: 'Build a transactional order service', duration: '90 min' },
      ]},
    ],
  },
  {
    title: 'Reactive Frontend Architecture',
    slug: 'reactive-frontend-architecture',
    summary: 'Build browser-native applications with fine-grained signals, stores, routing, persistence, offline queues, directives, and full frontend MVC.',
    description: 'Learn RawNode Reactive in both of its forms: a minimal fine-grained reactive runtime and a complete, browser-native MVC framework with routing, controllers, state, caching, persistence, and isomorphic view conventions.',
    category: 'frontend',
    level: 'intermediate',
    format: 'hybrid',
    tags: ['reactive', 'signals', 'state', 'frontend', 'routing', 'offline'],
    icon: 'tabler-atom',
    accent: '#c6a8e8',
    duration_minutes: 600,
    lesson_count: 36,
    project_count: 4,
    rating_average: 4.9,
    rating_count: 244,
    enrollment_count: 1012,
    featured: true,
    free: true,
    certificate: true,
    learning_path: 'full-stack-developer',
    outcomes: [
      'Use signals, computed values, effects, stores, and directives.',
      'Design browser-native routers, controllers, middleware, and guards.',
      'Persist state and synchronize offline mutations safely.',
      'Build a complete frontend MVC application without mixing server responsibilities.',
    ],
    prerequisites: ['Modern browser JavaScript', 'Basic frontend state concepts'],
    curriculum: [
      { order: 1, title: 'Fine-Grained Reactivity', lessons: [
        { type: 'article', title: 'Signals, computed values, and effects', duration: '30 min' },
        { type: 'project', title: 'Build a persistent reactive store', duration: '55 min' },
      ]},
      { order: 2, title: 'Frontend MVC', lessons: [
        { type: 'video', title: 'Independent runtime, shared architecture', duration: '28 min' },
        { type: 'project', title: 'Build a browser-native dashboard', duration: '95 min' },
      ]},
    ],
  },
  {
    title: 'Live Components and Realtime UX',
    slug: 'live-components-realtime-ux',
    summary: 'Create server-backed interactive components with actions, signed state, persistence, broadcasting, rooms, and realtime collaboration.',
    description: 'Build Live components that preserve server authority while delivering responsive, collaborative interfaces through RawNode WebSocket, Events, state persistence, and secure action protocols.',
    category: 'realtime',
    level: 'intermediate',
    format: 'video',
    tags: ['live', 'websocket', 'components', 'broadcast', 'persistence'],
    icon: 'tabler-bolt',
    accent: '#e7c875',
    duration_minutes: 420,
    lesson_count: 27,
    project_count: 3,
    rating_average: 4.7,
    rating_count: 176,
    enrollment_count: 740,
    featured: false,
    free: true,
    certificate: true,
    learning_path: 'full-stack-developer',
    outcomes: [
      'Create stateful Live components and secure server actions.',
      'Persist component state by user, session, room, or application.',
      'Broadcast changes and coordinate collaborative interfaces.',
      'Choose correctly between Live, Reactive, REST, and WebSocket APIs.',
    ],
    prerequisites: ['RawNode Fundamentals', 'Basic WebSocket concepts'],
  },
  {
    title: 'Multi-Protocol Systems with RawNode',
    slug: 'multi-protocol-systems',
    summary: 'Design HTTP, WebSocket, TCP, and UDP services around shared business logic, observability, lifecycle, and deployment boundaries.',
    description: 'Build a production multi-protocol application using RawNode HTTP, WebSocket, TCP, UDP, Events, Redis, shared services, health checks, and graceful lifecycle management.',
    category: 'networking',
    level: 'advanced',
    format: 'project',
    tags: ['http', 'websocket', 'tcp', 'udp', 'protocols', 'networking'],
    icon: 'tabler-network',
    accent: '#f2a766',
    duration_minutes: 660,
    lesson_count: 34,
    project_count: 5,
    rating_average: 4.8,
    rating_count: 133,
    enrollment_count: 522,
    featured: false,
    free: true,
    certificate: true,
    learning_path: 'realtime-engineer',
    outcomes: [
      'Share application services safely across multiple protocols.',
      'Apply protocol-specific backpressure, validation, and error handling.',
      'Design presence, rooms, request/reply, and event fanout.',
      'Deploy and observe multi-worker network applications.',
    ],
    prerequisites: ['Intermediate Node.js', 'Networking fundamentals'],
  },
  {
    title: 'Authentication, Access, and Security',
    slug: 'authentication-access-security',
    summary: 'Build secure identities, sessions, tokens, guards, roles, permissions, policies, rate limits, and audit trails.',
    description: 'A source-grounded course covering RawNode Auth, Access, Session, Hash, JWT, Validator, HTTP security, object-level authorization, audit trails, and production security operations.',
    category: 'security',
    level: 'advanced',
    format: 'article',
    tags: ['auth', 'access', 'rbac', 'session', 'jwt', 'security'],
    icon: 'tabler-shield-lock',
    accent: '#ef8f8f',
    duration_minutes: 510,
    lesson_count: 30,
    project_count: 4,
    rating_average: 4.8,
    rating_count: 201,
    enrollment_count: 890,
    featured: false,
    free: true,
    certificate: true,
    learning_path: 'backend-developer',
    outcomes: [
      'Design clear authentication and authorization boundaries.',
      'Implement sessions, tokens, password hashing, and remember-me flows.',
      'Build role, permission, policy, and object-level access checks.',
      'Add rate limits, audit history, security diagnostics, and runbooks.',
    ],
    prerequisites: ['Backend development fundamentals'],
  },
  {
    title: 'Production Deployment and Observability',
    slug: 'production-deployment-observability',
    summary: 'Harden, deploy, monitor, scale, and operate RawNode applications with health checks, metrics, logs, process management, and runbooks.',
    description: 'Prepare RawNode applications for production with secure configuration, process supervision, clustering, graceful shutdown, structured logs, Prometheus metrics, health checks, deployment validation, and incident response.',
    category: 'operations',
    level: 'advanced',
    format: 'workshop',
    tags: ['deployment', 'observability', 'metrics', 'logging', 'operations'],
    icon: 'tabler-activity-heartbeat',
    accent: '#9fb0c3',
    duration_minutes: 480,
    lesson_count: 26,
    project_count: 3,
    rating_average: 4.9,
    rating_count: 152,
    enrollment_count: 618,
    featured: false,
    free: true,
    certificate: true,
    learning_path: 'platform-engineer',
    outcomes: [
      'Create production configuration and deployment checklists.',
      'Implement health, readiness, metrics, logs, and diagnostics.',
      'Operate multiple workers with graceful startup and shutdown.',
      'Write incident runbooks and validate recovery procedures.',
    ],
    prerequisites: ['RawNode Fundamentals', 'Basic production operations'],
  },
].map((course) => ({
  ...course,

  // Public counters should represent actual activity. Demo metrics are opt-in
  // for local visual testing and are never enabled by default.
  ...(demoMetrics
    ? {}
    : {
        rating_average: 0,
        rating_count: 0,
        enrollment_count: 0,
      }),

  status: 'published',
  visibility: 'public',
  rawnode_version: '1.x',
  language: 'en',
  instructor: {
    name: 'RawNode Team',
    title: 'Framework maintainers',
    avatar: '',
  },
  published_at: now,
}));

const update = !process.argv.includes('--no-update');
let created = 0;
let updated = 0;
let skipped = 0;

try {
  const uri = mongoUri();
  const database = process.env.DB_NAME || 'rawnode';

  await Mongo.connect(uri, {
    dbName: database,
    database,
  });

  for (const record of courses) {
    const existing = await LearnCourse
      .query()
      .where('slug', record.slug)
      .first();

    if (existing) {
      if (!update) {
        skipped += 1;
        continue;
      }

      for (const [key, value] of Object.entries(record)) {
        existing.set(key, value);
      }

      await existing.save();
      updated += 1;
      continue;
    }

    await LearnCourse.create(record);
    created += 1;
  }

  console.log(JSON.stringify({
    ok: true,
    collection: LearnCourse.collectionName,
    created,
    updated,
    skipped,
    total: courses.length,
  }, null, 2));
} finally {
  await Mongo.close().catch(() => {});
}