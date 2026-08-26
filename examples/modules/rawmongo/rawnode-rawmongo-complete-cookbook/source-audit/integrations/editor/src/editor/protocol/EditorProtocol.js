'use strict';

import { normalizeEditorOperation } from '../core/Operation.js';
import { EditorInputError } from '../core/EditorError.js';

export const EDITOR_PROTOCOL_VERSIONS = Object.freeze([1, 2]);

export class EditorProtocol {
  constructor(options = {}) {
    this.supportedVersions = Object.freeze([...(options.supportedVersions || EDITOR_PROTOCOL_VERSIONS)]);
    this.defaultVersion = Number(options.defaultVersion || 1);
  }

  negotiate(value) {
    const version = Number(value || this.defaultVersion);
    if (!this.supportedVersions.includes(version)) {
      throw new EditorInputError(`Unsupported editor protocol version ${version}.`, {
        code: 'EDITOR_PROTOCOL_UNSUPPORTED',
        details: { version, supportedVersions: this.supportedVersions },
      });
    }
    return version;
  }

  decode(input = {}, context = {}) {
    const envelope = input?.operation ? input : { operation: input };
    const version = this.negotiate(envelope.protocolVersion || envelope.version || envelope.operation?.protocolVersion);
    const operation = normalizeEditorOperation({
      ...envelope.operation,
      protocolVersion: version,
      clientId: envelope.clientId || envelope.operation?.clientId,
      clientSequence: envelope.clientSequence ?? envelope.operation?.clientSequence,
      correlationId: envelope.correlationId || context.correlationId,
      causationId: envelope.causationId || context.causationId,
    });
    return {
      protocolVersion: version,
      requestId: envelope.requestId || context.requestId || null,
      operation,
    };
  }

  ack(result, envelope = {}) {
    return {
      ok: true,
      protocolVersion: envelope.protocolVersion || result.operation?.protocolVersion || this.defaultVersion,
      requestId: envelope.requestId || null,
      document: result.document,
      version: result.document?.version ?? null,
      operation: result.operation,
      atomic: result.atomic === true,
      duplicate: result.duplicate === true,
      recovered: result.recovered === true,
      warnings: result.warnings || [],
    };
  }
}
