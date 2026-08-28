'use strict';

export async function requestInput(req) {
  if (typeof req?.all === 'function') return await req.all();
  if (typeof req?.input === 'function') {
    const value = await req.input();
    if (value && typeof value === 'object') return value;
  }
  if (typeof req?.body === 'function') {
    const value = await req.body();
    if (value && typeof value === 'object') return value;
  }
  if (req?.body && typeof req.body === 'object') return req.body;
  return {};
}

export function queryValue(req, name, fallback = '') {
  if (typeof req?.query === 'function') {
    const query = req.query();
    return query?.[name] ?? fallback;
  }
  return req?.query?.[name] ?? fallback;
}

export function requestPath(req) {
  const value = typeof req?.path === 'function' ? req.path() : req?.pathname ?? req?.url ?? '/';
  return String(value || '/').split(/[?#]/, 1)[0] || '/';
}

export function attachInstitutionalActor(req, actor, governanceException = null) {
  req.workflowActor = actor;
  req.user = actor;
  req.institutionalActor = actor;
  req.context ??= {};
  req.context.auth ??= {};
  req.context.auth.user = actor;
  req.context.workflow ??= {};
  if (governanceException) req.context.workflow.governanceException = governanceException;
  return req;
}
