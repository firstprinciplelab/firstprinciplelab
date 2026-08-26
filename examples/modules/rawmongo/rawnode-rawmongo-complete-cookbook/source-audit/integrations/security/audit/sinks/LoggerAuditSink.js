'use strict';

const WEIGHT = Object.freeze({ info: 0, low: 1, warning: 2, medium: 3, high: 4, critical: 5 });

/**
 * Human-facing audit projection.
 *
 * The logger sink is intentionally not a durable audit store. It emits compact
 * high-signal summaries by default and never prints full request/response
 * evidence unless structured output is explicitly enabled.
 */
export class LoggerAuditSink {
  constructor(logger = console, options = {}) {
    this.name = options.name || 'logger';
    this.logger = logger;
    this.level = options.level || 'info';
    this.minSeverity = normalizeSeverity(options.minSeverity || 'high');
    this.prefix = options.prefix || '[RawNode Security Audit]';
    this.structured = options.structured === true;
    this.includeEvidence = options.includeEvidence === true;
    this.stats = { written: 0, filtered: 0, errors: 0 };
  }

  async write(entry) {
    const severity = normalizeSeverity(entry?.event?.severity || entry?.severity || 'info');
    if (WEIGHT[severity] < WEIGHT[this.minSeverity]) {
      this.stats.filtered++;
      return false;
    }

    const methodName = severity === 'critical'
      ? 'error'
      : severity === 'high'
        ? 'warn'
        : this.level;
    const method = this.logger?.[methodName] || this.logger?.log || console.log;
    const value = this.structured
      ? projectStructured(entry, this.includeEvidence)
      : projectSummary(entry);

    try {
      await method.call(this.logger, this.prefix, value);
      this.stats.written++;
      return true;
    } catch (error) {
      this.stats.errors++;
      throw error;
    }
  }

  async writeBatch(entries) {
    let written = 0;
    for (const entry of entries) if (await this.write(entry)) written++;
    return written;
  }

  health() {
    return {
      ok: !!this.logger,
      ready: !!this.logger,
      live: true,
      name: this.name,
      minSeverity: this.minSeverity,
      structured: this.structured,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

function projectSummary(entry) {
  const event = entry?.event || entry || {};
  return {
    id: event.id || null,
    name: event.name || event.action || 'security.event',
    severity: normalizeSeverity(event.severity),
    outcome: event.outcome || 'observed',
    module: event.source?.module || event.category || 'security',
    occurredAt: event.occurredAt || null,
    requestId: event.trace?.requestId || null,
    correlationId: event.trace?.correlationId || null,
    incidentId: event.incident?.id || null,
    policyCode: event.policy?.code || event.policy?.decisionCode || null,
  };
}

function projectStructured(entry, includeEvidence) {
  if (includeEvidence) return entry;
  const event = entry?.event || entry || {};
  return {
    ...entry,
    event: {
      ...event,
      evidence: event.evidence == null ? event.evidence : '[omitted]',
    },
  };
}

function normalizeSeverity(value) {
  const normalized = String(value || 'info').toLowerCase();
  return Object.prototype.hasOwnProperty.call(WEIGHT, normalized) ? normalized : 'info';
}

export default LoggerAuditSink;
