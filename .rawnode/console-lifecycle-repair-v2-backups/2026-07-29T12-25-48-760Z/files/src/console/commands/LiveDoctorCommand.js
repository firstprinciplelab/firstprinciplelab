'use strict';

// src/console/commands/LiveDoctorCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, resolveLive, summarizeHealth } from './LiveCommandSupport.js';

function pushIssue(list, severity, code, message, meta = {}) {
  list.push({ severity, code, message, ...meta });
}

export class LiveDoctorCommand extends Command {
  signature = 'live:doctor';
  description = 'Enterprise diagnostics for RawNode Live runtime, transports, assets, rooms, state, and security.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const issues = [];
    const health = summarizeHealth(typeof live.health === 'function' ? live.health() : {});
    const manifest = typeof live.manifest === 'function' ? live.manifest() : {};

    const ws = safeResolve(this.app, 'ws');
    const tcp = safeResolve(this.app, 'tcp');
    const state = safeResolve(this.app, 'live.state') || live.stateStore;
    const metrics = safeResolve(this.app, 'live.metrics') || live.metrics;
    const cluster = safeResolve(this.app, 'live.cluster');
    const registry = safeResolve(this.app, 'live.registry') || live.registry;

    if (!health.secretConfigured) pushIssue(issues, 'error', 'LIVE_SECRET_MISSING', 'Live secret/key ring is not configured. Production must not use the dev fallback.');
    if (!ws && !tcp) pushIssue(issues, 'warning', 'LIVE_TRANSPORT_MISSING', 'No ws or tcp transport is resolvable. SSR may work, but interactive Live updates will not attach.');
    if (!registry?.list?.().length) pushIssue(issues, 'warning', 'LIVE_COMPONENTS_EMPTY', 'No Live components are registered. Check live.components.paths / autoRegister.');
    if (!metrics) pushIssue(issues, 'warning', 'LIVE_METRICS_MISSING', 'Live metrics service is not resolvable.');
    if (!state) pushIssue(issues, 'warning', 'LIVE_STATE_MISSING', 'Live state store is not resolvable.');

    const liveConfig = safeResolve(this.app, 'live.config') || {};
    const explicit = liveConfig?.actions?.explicit ?? live?.actionOptions?.explicit;
    if (health.env === 'production' && explicit !== true) {
      pushIssue(issues, 'error', 'LIVE_EXPLICIT_ACTIONS_OFF', 'LIVE_EXPLICIT_ACTIONS must be enabled in production.');
    }

    const clusterEnabled = liveConfig?.cluster?.enabled === true || process.env.LIVE_CLUSTER_ENABLED === 'true';
    if (clusterEnabled && !cluster) pushIssue(issues, 'warning', 'LIVE_CLUSTER_MISSING', 'LIVE_CLUSTER_ENABLED=true but live.cluster is not resolvable.');

    const assetManifest = safeResolve(this.app, 'live.assetManifest') || null;
    const report = {
      ok: !issues.some((issue) => issue.severity === 'error'),
      health,
      transports: { ws: !!ws, tcp: !!tcp },
      registry: { count: registry?.list?.().length || 0, components: registry?.list?.() || [] },
      manifest,
      state: state?.constructor?.name || null,
      metrics: metrics?.snapshot?.() || null,
      cluster: cluster ? { started: !!cluster.started, channel: cluster.channel || null, nodeId: cluster.nodeId || null } : null,
      assetManifest,
      issues,
    };

    if (flagOn(flags, 'json')) return report;

    this.section('RawNode Live Doctor');
    this.line(`${report.ok ? this.green('OK') : this.red('FAIL')} env=${health.env} components=${health.components} rooms=${health.rooms}`);
    this.line(`Transports: ws=${report.transports.ws ? 'yes' : 'no'} tcp=${report.transports.tcp ? 'yes' : 'no'}`);
    this.line(`State: ${report.state || 'n/a'}`);
    this.line(`Cluster: ${report.cluster ? `yes channel=${report.cluster.channel}` : 'no'}`);

    if (issues.length) {
      this.section('Issues');
      for (const issue of issues) {
        const mark = issue.severity === 'error' ? this.red('ERROR') : issue.severity === 'warning' ? this.yellow('WARN') : this.cyan('INFO');
        this.line(`${mark.padEnd(14)} ${issue.code.padEnd(30)} ${issue.message}`);
      }
    } else {
      this.success('Live runtime diagnostics passed.');
    }

    if (!report.ok) process.exitCode = 1;
    return report;
  }
}

export default LiveDoctorCommand;
