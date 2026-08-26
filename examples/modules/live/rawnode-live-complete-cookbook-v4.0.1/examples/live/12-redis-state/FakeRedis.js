'use strict';
export class FakeRedis {
  constructor() { this.values = new Map(); this.lists = new Map(); }
  async sendCommand(command, ...args) {
    const parts = Array.isArray(command) ? command : [command, ...args];
    const op = String(parts[0]).toUpperCase();
    const a = parts.slice(1).map(String);
    if (op === 'GET') return this.values.get(a[0]) ?? null;
    if (op === 'INCR') { const next = Number(this.values.get(a[0]) || 0) + 1; this.values.set(a[0], String(next)); return next; }
    if (op === 'SET') {
      const [key, value] = a;
      if (a.includes('NX') && this.values.has(key)) return null;
      this.values.set(key, value);
      return 'OK';
    }
    if (op === 'DEL') { let count = 0; for (const key of a) if (this.values.delete(key)) count++; return count; }
    if (op === 'LPUSH') { const [key, ...values] = a; const list = this.lists.get(key) || []; list.unshift(...values); this.lists.set(key, list); return list.length; }
    if (op === 'LTRIM') { const [key, start, end] = a; const list = this.lists.get(key) || []; this.lists.set(key, list.slice(Number(start), Number(end) + 1)); return 'OK'; }
    if (op === 'LRANGE') { const [key, start, end] = a; return (this.lists.get(key) || []).slice(Number(start), Number(end) + 1); }
    if (op === 'EVAL') {
      const numberOfKeys = Number(a[1]);
      const keys = a.slice(2, 2 + numberOfKeys);
      const argv = a.slice(2 + numberOfKeys);
      if (numberOfKeys === 2) {
        const [revKey, stateKey] = keys;
        const expected = Number(argv[0] || 0);
        const payload = argv[1];
        const current = Number(this.values.get(revKey) || 0);
        if (current !== expected) return [0, current, this.values.get(stateKey) ?? null];
        const next = current + 1;
        this.values.set(revKey, String(next));
        this.values.set(stateKey, payload);
        return [1, next, payload];
      }
      if (numberOfKeys === 1) {
        const [key] = keys;
        const [token] = argv;
        if (this.values.get(key) === token) { this.values.delete(key); return 1; }
        return 0;
      }
    }
    if (op === 'PEXPIRE' || op === 'EXPIRE') return 1;
    throw new Error(`Unsupported fake Redis command: ${op}`);
  }
}
export default FakeRedis;
