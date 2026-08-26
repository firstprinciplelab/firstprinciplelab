'use strict';

import { forbidden } from '../errors.js';

function asArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
function matchOne(pattern, value) {
  if (pattern === '*') return true;
  const p = String(pattern ?? '');
  const v = String(value ?? '');
  if (p === v) return true;
  if (!p.includes('*')) return false;
  const re = new RegExp('^' + p.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(v);
}
function anyMatch(patterns, value) { return asArray(patterns).some((p) => matchOne(p, value)); }

export class PolicyEngine {
  constructor(policies = {}) {
    this.policies = policies || {};
    this.roles = this.policies.roles || {};
    this.rules = asArray(this.policies.rules);
    this.defaultEffect = this.policies.defaultEffect || this.policies.default || 'allow';
  }

  async authorize(input) {
    const result = await this.check(input);
    if (!result.allow) throw forbidden(`Access denied: ${result.reason}`, { input, result });
    return result;
  }

  async check({ action, resource, authContext = {}, attrs = {}, metadata = null }) {
    const ctx = { action, resource, auth: authContext || {}, attrs: attrs || {}, metadata };

    if (metadata?.acl && !this._aclAllows(metadata.acl, ctx)) {
      return { allow: false, reason: 'object-acl' };
    }

    for (const role of asArray(authContext.role || authContext.roles)) {
      const rolePolicy = this.roles[role];
      if (!rolePolicy) continue;
      const denied = await this._matchesStatements(rolePolicy.deny, ctx);
      if (denied) return { allow: false, reason: `role:${role}:deny` };
      const allowed = await this._matchesStatements(rolePolicy.allow, ctx);
      if (allowed) return { allow: true, reason: `role:${role}:allow` };
    }

    for (const rule of this.rules) {
      if (!await this._matchesRule(rule, ctx)) continue;
      const effect = String(rule.effect || 'allow').toLowerCase();
      if (effect === 'deny') return { allow: false, reason: rule.reason || 'rule-deny' };
      if (effect === 'allow') return { allow: true, reason: rule.reason || 'rule-allow' };
    }

    return { allow: this.defaultEffect !== 'deny', reason: `default:${this.defaultEffect}` };
  }

  async _matchesStatements(statements, ctx) {
    for (const st of asArray(statements)) {
      if (await this._matchesRule(st, ctx)) return true;
    }
    return false;
  }

  async _matchesRule(rule, ctx) {
    if (!rule) return false;
    if (typeof rule === 'function') return !!(await rule(ctx));
    if (rule.actions && !anyMatch(rule.actions, ctx.action)) return false;
    if (rule.action && !anyMatch(rule.action, ctx.action)) return false;
    if (rule.resources && !anyMatch(rule.resources, ctx.resource)) return false;
    if (rule.resource && !anyMatch(rule.resource, ctx.resource)) return false;
    if (rule.roles) {
      const roles = asArray(ctx.auth.role || ctx.auth.roles);
      if (!roles.some((r) => asArray(rule.roles).includes(r))) return false;
    }
    if (typeof rule.when === 'function') return !!(await rule.when(ctx));
    if (rule.when && typeof rule.when === 'object') {
      for (const [k, expected] of Object.entries(rule.when)) {
        const actual = k.split('.').reduce((o, part) => o == null ? undefined : o[part], ctx);
        if (actual !== expected) return false;
      }
    }
    return true;
  }

  _aclAllows(acl, ctx) {
    const userId = ctx.auth.userId || ctx.auth.id || ctx.auth.sub;
    if (!acl || acl.public === true) return true;
    if (acl.ownerId && userId && acl.ownerId === userId) return true;
    const grants = asArray(acl.grants);
    for (const grant of grants) {
      if (grant.userId && grant.userId !== userId) continue;
      if (grant.actions && !anyMatch(grant.actions, ctx.action)) continue;
      return true;
    }
    return false;
  }
}


