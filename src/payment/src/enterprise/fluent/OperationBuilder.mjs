'use strict';

export class OperationBuilder {
  constructor(scope, operation, data = {}, execution = {}) {
    this.scope = scope;
    this.operation = String(operation);
    this.data = freezeData(data);
    this.execution = Object.freeze({ ...(execution || {}) });
    Object.freeze(this);
  }

  clone(values = {}) {
    return new this.constructor(
      values.scope || this.scope,
      values.operation || this.operation,
      values.data === undefined ? this.data : values.data,
      values.execution || this.execution,
    );
  }

  with(values = {}) { return this.clone({ data: { ...(this.data || {}), ...values } }); }
  set(key, value) { return this.with({ [key]: value }); }
  metadata(values = {}) { return this.with({ metadata: { ...(this.data?.metadata || {}), ...(values || {}) } }); }
  description(value) { return this.set('description', String(value)); }
  idempotencyKey(value) { return this.clone({ execution: { ...this.execution, idempotencyKey: String(value) } }); }
  timeout(ms) { return this.clone({ execution: { ...this.execution, timeoutMs: Number(ms) } }); }
  signal(signal) { return this.clone({ execution: { ...this.execution, signal } }); }
  attempts(maxAttempts) { return this.clone({ execution: { ...this.execution, maxAttempts: Number(maxAttempts) } }); }
  raw(enabled = true) { return this.clone({ execution: { ...this.execution, rawResult: enabled === true } }); }
  normalized(enabled = true) { return this.raw(!enabled); }

  execute(options = {}) {
    const execution = {
      ...this.scope.execution,
      ...this.execution,
      ...options,
      context: { ...this.scope.context, ...(options.context || {}) },
      tenantId: options.tenantId ?? this.scope.context.tenantId,
      actorId: options.actorId ?? this.scope.context.actorId,
    };
    if (execution.queueByDefault === true) return this.queue(options);
    return this.scope.manager.execute(this.operation, this.scope.providerName, this.data, execution);
  }

  send(options = {}) { return this.execute(options); }
  submit(options = {}) { return this.execute(options); }

  queue(options = {}) {
    return this.scope.manager.queueOperation(
      this.operation,
      this.scope.providerName,
      this.data,
      {
        ...this.scope.execution,
        ...this.execution,
        ...options,
        context: { ...this.scope.context, ...(options.context || {}) },
        tenantId: options.tenantId ?? this.scope.context.tenantId,
        actorId: options.actorId ?? this.scope.context.actorId,
      },
    );
  }

  rawProvider() { return this.scope.raw(); }
  toJSON() { return { provider: this.scope.providerName, operation: this.operation, data: this.data, execution: this.execution }; }
}

function freezeData(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return Object.freeze(value.slice());
  return Object.freeze({ ...value });
}

export default OperationBuilder;
