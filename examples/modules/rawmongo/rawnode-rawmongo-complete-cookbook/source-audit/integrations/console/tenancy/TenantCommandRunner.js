'use strict';

import { Writable } from 'node:stream';

export class TenantCommandRunner {
  constructor(options = {}) {
    if (!options.manager) throw new TypeError('TenantCommandRunner requires a ConsoleManager.');
    this.manager = options.manager;
    this.concurrency = Math.max(1, Number(options.concurrency) || 4);
    this.maxOutputBytes = Math.max(1_024, Number(options.maxOutputBytes) || 4 * 1024 * 1024);
  }

  async run(command, tenants = [], args = [], options = {}) {
    const values = [...new Set((Array.isArray(tenants) ? tenants : [tenants])
      .filter((value) => value != null)
      .map(String))];
    const queue = values.map((tenant, index) => ({ tenant, index }));
    const results = new Array(values.length);
    let stopped = false;
    const workerCount = Math.min(this.concurrency, Math.max(1, queue.length));
    const workers = Array.from({ length: workerCount }, async () => {
      while (!stopped) {
        if (options.signal?.aborted) {
          throw options.signal.reason || new DOMException('Tenant command run aborted.', 'AbortError');
        }
        const task = queue.shift();
        if (!task) break;
        const output = sink(options.maxOutputBytes || this.maxOutputBytes);
        const errorOutput = sink(options.maxOutputBytes || this.maxOutputBytes);
        const result = await this.manager.runCommand(command, args, {
          ...options,
          tenant: task.tenant,
          output,
          errorOutput,
          format: 'json',
          noInteraction: true,
          setProcessExitCode: false,
        });
        results[task.index] = {
          tenant: task.tenant,
          result: result.toJSON?.() || result,
          output: output.text(),
          errorOutput: errorOutput.text(),
          truncated: { output: output.truncated, errorOutput: errorOutput.truncated },
        };
        if (result.ok === false && options.continueOnError === false) stopped = true;
      }
    });
    await Promise.all(workers);
    const completed = results.filter(Boolean);
    return {
      ok: completed.length === values.length && completed.every((entry) => entry.result.ok),
      command,
      tenantCount: completed.length,
      requestedTenantCount: values.length,
      results: completed,
    };
  }
}

function sink(maxBytes) {
  const chunks = [];
  let bytes = 0;
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = Math.max(0, maxBytes - bytes);
      if (remaining > 0) {
        const accepted = input.length > remaining ? input.subarray(0, remaining) : input;
        chunks.push(accepted);
        bytes += accepted.length;
      }
      if (input.length > remaining) stream.truncated = true;
      callback();
    },
  });
  stream.isTTY = false;
  stream.truncated = false;
  stream.text = () => Buffer.concat(chunks).toString('utf8');
  return stream;
}
export default TenantCommandRunner;
