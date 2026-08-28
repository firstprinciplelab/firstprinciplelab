'use strict';

import { deepFreeze } from '../Support/canonical.js';

const DOMAINS = Object.freeze([
  Object.freeze({ key: 'publication', label: 'Publication', permission: 'workflow.instance.read' }),
  Object.freeze({ key: 'research', label: 'Research', permission: 'research.workspace.access' }),
  Object.freeze({ key: 'rawnode', label: 'RawNode release', permission: 'technology.workspace.access' }),
]);

export class RoleAwareWorkQueueService {
  constructor(options = {}) {
    this.publication = options.publication;
    this.research = options.research;
    this.rawnode = options.rawnode;
    this.notifications = options.notifications;
  }

  async queue(actor) {
    actor.assertAuthenticated?.();
    const domainResults = [];
    for (const domain of DOMAINS) {
      if (!allowed(actor, domain.permission, domain.key)) continue;
      const runtime = this[domain.key];
      if (!runtime?.service?.workQueue) continue;
      try {
        const queue = await runtime.service.workQueue(actor);
        domainResults.push({ domain, queue });
      } catch (error) {
        domainResults.push({ domain, queue: { tasks: [], instances: [] }, error: { code: error?.code || 'WORK_QUEUE_UNAVAILABLE', message: error?.message || String(error) } });
      }
    }

    const tasks = new Map();
    const instances = new Map();
    for (const { domain, queue } of domainResults) {
      for (const instance of queue.instances || []) {
        if (!instances.has(instance.id)) instances.set(instance.id, enrichInstance(instance, domain));
      }
      for (const task of queue.tasks || []) {
        if (!tasks.has(task.id)) tasks.set(task.id, enrichTask(task, instances.get(task.instanceId), domain));
      }
    }

    const unreadNotifications = this.notifications
      ? await this.notifications.countUnread(actor.id, actor.organizationId)
      : 0;
    const recentNotifications = this.notifications
      ? await this.notifications.listNotifications({ accountId: actor.id, organizationId: actor.organizationId, limit: 5 })
      : [];

    const taskList = [...tasks.values()].sort((left, right) => (
      urgencyWeight(right.urgency) - urgencyWeight(left.urgency)
      || String(left.createdAt).localeCompare(String(right.createdAt))
    ));
    const instanceList = [...instances.values()].sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)));
    const summaries = domainResults.map(({ domain, queue, error }) => deepFreeze({
      key: domain.key,
      label: domain.label,
      tasks: (queue.tasks || []).length,
      instances: (queue.instances || []).length,
      error: error || null,
    }));

    return deepFreeze({
      actor,
      tasks: taskList,
      instances: instanceList,
      domains: summaries,
      unreadNotifications,
      recentNotifications,
    });
  }
}

function allowed(actor, permission, domain) {
  if (actor?.isOwner || actor?.hasRole?.('institution.owner')) return true;
  if (actor?.can?.(permission)) {
    if (domain === 'publication') return actor.roles?.some((role) => String(role).startsWith('publication.')) || actor.hasRole?.('workflow.administrator');
    return true;
  }
  return false;
}

function enrichInstance(instance, domain) {
  return deepFreeze({
    ...instance,
    domain: domain.key,
    domainLabel: domain.label,
    actionUrl: instanceUrl(instance, domain.key),
  });
}

function enrichTask(task, instance, domain) {
  return deepFreeze({
    ...task,
    domain: domain.key,
    domainLabel: domain.label,
    actionUrl: instance?.actionUrl || taskUrl(task, domain.key),
    state: instance?.state || null,
    instanceVersion: instance?.version || null,
    urgency: task.urgency || 'normal',
  });
}

function instanceUrl(instance, domain) {
  if (domain === 'publication') return `/workspace/publications/${encodeURIComponent(instance.subjectId)}/workflow`;
  if (domain === 'research') return `/workspace/research/projects/${encodeURIComponent(instance.metadata?.projectId || 'fpl-rp-2026-001')}/workflow`;
  if (domain === 'rawnode') return `/workspace/rawnode/releases/${encodeURIComponent(instance.subjectId)}/workflow`;
  return '/workspace/work-queue';
}
function taskUrl(task, domain) { return instanceUrl({ subjectId: task.subjectId, metadata: {} }, domain); }
function urgencyWeight(value) { return ({ critical: 4, high: 3, normal: 2, low: 1 })[String(value || '').toLowerCase()] || 0; }

export default RoleAwareWorkQueueService;
