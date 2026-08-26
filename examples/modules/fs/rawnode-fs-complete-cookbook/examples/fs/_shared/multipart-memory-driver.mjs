import { randomUUID, createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver, MemoryDriver, StorageCapability } from '#fs';

async function collect(stream, signal) {
  const chunks = []; let bytes = 0;
  for await (const chunk of stream) {
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error('Multipart part aborted.');
    const buffer = Buffer.from(chunk); chunks.push(buffer); bytes += buffer.length;
  }
  return Buffer.concat(chunks, bytes);
}

export class MultipartMemoryDriver extends BaseDriver {
  constructor(options = {}) {
    const delegate = options.delegate || new MemoryDriver(options);
    super({
      ...options,
      name: options.name || 'multipart-memory',
      capabilities: [...delegate.capabilities,
        StorageCapability.MULTIPART,
        StorageCapability.MULTIPART_CREATE,
        StorageCapability.MULTIPART_UPLOAD_PART,
        StorageCapability.MULTIPART_COMPLETE,
        StorageCapability.MULTIPART_ABORT,
      ],
      capabilityDetails: {
        [StorageCapability.MULTIPART]: { implementation: 'application-extension', atomicity: 'completion-defined' },
      },
    });
    this.delegate = delegate;
    this.sessions = new Map();
  }
  async boot() { await super.boot(); await this.delegate.boot(); return this; }
  async close() { this.sessions.clear(); await this.delegate.close(); await super.close(); }
  read(input) { return this.delegate.read(input); }
  write(input) { return this.delegate.write(input); }
  append(input) { return this.delegate.append(input); }
  remove(input) { return this.delegate.remove(input); }
  mkdir(input) { return this.delegate.mkdir(input); }
  stat(input) { return this.delegate.stat(input); }
  exists(input) { return this.delegate.exists(input); }
  list(input) { return this.delegate.list(input); }
  copy(input) { return this.delegate.copy(input); }
  move(input) { return this.delegate.move(input); }
  async createMultipart(input = {}) {
    const uploadId = randomUUID();
    this.sessions.set(uploadId, { key: input.key, parts: new Map(), createdAt: Date.now(), ownerId: input.context?.authContext?.userId || input.operation?.principalId || null });
    return { uploadId, key: input.key };
  }
  async uploadPart(input = {}) {
    const session = this.sessions.get(String(input.uploadId));
    if (!session || session.key !== input.key) throw Object.assign(new Error('Multipart session not found.'), { code: 'RNFS_MULTIPART_SESSION_NOT_FOUND', status: 404 });
    const partNumber = Number(input.partNumber);
    if (!Number.isSafeInteger(partNumber) || partNumber < 1) throw new TypeError('partNumber must be a positive integer.');
    const body = await collect(input.stream, input.signal);
    const etag = createHash('md5').update(body).digest('hex');
    session.parts.set(partNumber, { body, etag });
    return { partNumber, etag, size: body.length };
  }
  async completeMultipart(input = {}) {
    const session = this.sessions.get(String(input.uploadId));
    if (!session || session.key !== input.key) throw Object.assign(new Error('Multipart session not found.'), { code: 'RNFS_MULTIPART_SESSION_NOT_FOUND', status: 404 });
    const requested = Array.isArray(input.parts) && input.parts.length ? input.parts : [...session.parts.keys()].sort((a, b) => a - b).map((partNumber) => ({ partNumber }));
    const bodies = requested.map((part) => session.parts.get(Number(part.partNumber))?.body);
    if (bodies.some((body) => !body)) throw Object.assign(new Error('Multipart completion references a missing part.'), { code: 'RNFS_MULTIPART_PART_MISSING', status: 409 });
    const body = Buffer.concat(bodies);
    const result = await this.delegate.write({ ...input, stream: Readable.from([body]), contentLength: body.length });
    this.sessions.delete(String(input.uploadId));
    return { ...result, uploadId: input.uploadId, parts: requested.length };
  }
  async abortMultipart(input = {}) {
    const existed = this.sessions.delete(String(input.uploadId));
    return { aborted: existed, uploadId: input.uploadId };
  }
  staleSessions(maxAgeMs = 60_000) {
    const cutoff = Date.now() - Math.max(0, Number(maxAgeMs) || 0);
    return [...this.sessions.entries()].filter(([, session]) => session.createdAt <= cutoff).map(([uploadId, session]) => ({ uploadId, key: session.key, createdAt: session.createdAt }));
  }
}
