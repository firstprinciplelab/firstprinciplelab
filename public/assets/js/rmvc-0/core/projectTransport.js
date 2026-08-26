'use strict';

function clone(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `project-${Date.now()}`;
}

function uid() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const initialProjects = [
  {
    id: 'p-1',
    name: 'RawNode Documentation',
    slug: 'rawnode-documentation',
    description: 'Official RawNode framework documentation and interactive examples.',
    status: 'active',
    progress: 82,
    budget: 48000,
    currency: 'USD',
    owner: 'Ericson',
    due_at: '2026-09-30T00:00:00.000Z',
    active: true,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-07-27T00:00:00.000Z',
  },
  {
    id: 'p-2',
    name: 'RawNode Reactive MVC',
    slug: 'rawnode-reactive-mvc',
    description: 'Browser-native MVC built on fine-grained reactive primitives.',
    status: 'active',
    progress: 68,
    budget: 36000,
    currency: 'USD',
    owner: 'Frontend Architecture',
    due_at: '2026-10-15T00:00:00.000Z',
    active: true,
    created_at: '2026-07-01T00:00:00.000Z',
    updated_at: '2026-07-27T00:00:00.000Z',
  },
  {
    id: 'p-3',
    name: 'RawNode Live',
    slug: 'rawnode-live',
    description: 'Signed server-driven real-time components over RawNode WebSocket.',
    status: 'planning',
    progress: 44,
    budget: 24000,
    currency: 'USD',
    owner: 'Realtime Platform',
    due_at: '2026-11-20T00:00:00.000Z',
    active: true,
    created_at: '2026-07-10T00:00:00.000Z',
    updated_at: '2026-07-27T00:00:00.000Z',
  },
];

function parseBody(body) {
  if (body == null) return {};
  if (typeof body === 'string') {
    try { return JSON.parse(body); } catch { return {}; }
  }
  if (body instanceof FormData) return Object.fromEntries(body.entries());
  return { ...body };
}

/**
 * Standalone memory transport used by the downloadable example.
 * Set data-rmvc-api-mode="http" to use the real RawNode API instead.
 */
export function createMemoryProjectTransport(seed = initialProjects) {
  const records = new Map(seed.map((project) => [project.id, clone(project)]));

  const byKey = (key) => [...records.values()].find((record) => record.id === key || record.slug === key) || null;

  return async (method, rawUrl, options = {}) => {
    if (options.signal?.aborted) throw options.signal.reason;
    const url = new URL(rawUrl, location.origin);
    const segments = url.pathname.split('/').filter(Boolean);
    const key = segments.at(-1) === 'projects' ? null : decodeURIComponent(segments.at(-1) || '');
    const verb = String(method || 'GET').toUpperCase();

    await new Promise((resolve, reject) => {
      const cleanup = () => options.signal?.removeEventListener?.('abort', abort);
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 90);
      const abort = () => {
        clearTimeout(timer);
        cleanup();
        reject(options.signal.reason || new DOMException('Aborted', 'AbortError'));
      };
      options.signal?.addEventListener?.('abort', abort, { once: true });
    });

    if (verb === 'GET' && !key) {
      const list = [...records.values()];
      const status = url.searchParams.get('status');
      const filtered = status ? list.filter((item) => item.status === status) : list;
      const direction = url.searchParams.get('sort')?.startsWith('-') ? -1 : 1;
      const field = (url.searchParams.get('sort') || 'name').replace(/^-/, '');
      filtered.sort((left, right) => String(left[field] ?? '').localeCompare(String(right[field] ?? '')) * direction);
      return { data: clone(filtered), meta: { total: filtered.length } };
    }

    if (verb === 'GET' && key) {
      const record = byKey(key);
      if (!record) throw Object.assign(new Error('Project not found.'), { status: 404, code: 'PROJECT_NOT_FOUND' });
      return { data: clone(record) };
    }

    if (verb === 'POST' && !key) {
      const input = parseBody(options.body);
      const now = new Date().toISOString();
      const record = {
        id: uid(),
        ...input,
        slug: input.slug || slugify(input.name),
        progress: Number(input.progress) || 0,
        budget: Number(input.budget) || 0,
        active: input.active !== false && input.active !== 'false',
        created_at: now,
        updated_at: now,
      };
      records.set(record.id, record);
      return { data: clone(record) };
    }

    if ((verb === 'PUT' || verb === 'PATCH') && key) {
      const current = byKey(key);
      if (!current) throw Object.assign(new Error('Project not found.'), { status: 404, code: 'PROJECT_NOT_FOUND' });
      const input = parseBody(options.body);
      const updated = {
        ...current,
        ...input,
        progress: input.progress == null ? current.progress : Number(input.progress),
        budget: input.budget == null ? current.budget : Number(input.budget),
        active: input.active == null ? current.active : input.active !== false && input.active !== 'false',
        updated_at: new Date().toISOString(),
      };
      records.set(current.id, updated);
      return { data: clone(updated) };
    }

    if (verb === 'DELETE' && key) {
      const current = byKey(key);
      if (!current) return { data: { deleted: false } };
      records.delete(current.id);
      return { data: { deleted: true, id: current.id } };
    }

    throw Object.assign(new Error(`Unsupported memory API operation: ${verb} ${url.pathname}`), {
      status: 405,
      code: 'MEMORY_API_METHOD_NOT_ALLOWED',
    });
  };
}

export function installProjectTransport(ProjectClass, mode = 'http') {
  if (String(mode).toLowerCase() === 'memory') {
    ProjectClass.useFetcher(createMemoryProjectTransport());
  }
  return ProjectClass;
}
