'use strict';

import { randomUUID } from 'node:crypto';
import { getMongoContext } from '../context.js';
import { Deadline } from './deadline.js';
import { defaultCommandDescriptors } from './command-descriptor.js';
import { OperationExecutionRecord } from './operation-state.js';

let operationCounter = 0;
function nextOperationId() {
  operationCounter = (operationCounter + 1) >>> 0;
  return `mongo:${process.pid}:${Date.now().toString(36)}:${operationCounter.toString(36)}:${randomUUID().slice(0, 8)}`;
}

export function commandName(command) {
  if (!command || typeof command !== 'object') return 'unknown';
  return Object.keys(command).find((key) => key[0] !== '$') || 'unknown';
}

function aggregateWrites(command) {
  return Array.isArray(command?.pipeline) && command.pipeline.some((stage) => stage?.$out !== undefined || stage?.$merge !== undefined);
}

function findAndModifyWrites(command) {
  return command?.update != null || command?.remove === true;
}

export function classifyCommand(command, options = {}) {
  const name = commandName(command);
  const registry = options.commandDescriptors
    || options.commandDescriptorRegistry
    || options.descriptorRegistry
    || defaultCommandDescriptors;
  let classification = registry.classify(name, command, options);

  // Aggregate and findAndModify are polymorphic commands. Their canonical
  // descriptors remain stable while the concrete operation classification is
  // derived from the command document.
  if (name === 'aggregate' && aggregateWrites(command)) {
    classification = Object.freeze({
      ...classification,
      read: false,
      write: true,
      retryableRead: false,
      retryableWrite: false,
      requiresPrimary: true,
      idempotent: false,
      outcomeSensitive: true,
    });
  } else if (name === 'findAndModify' && !findAndModifyWrites(command)) {
    classification = Object.freeze({
      ...classification,
      read: true,
      write: false,
      retryableRead: false,
      retryableWrite: false,
      requiresPrimary: false,
      idempotent: false,
      outcomeSensitive: false,
    });
  }
  return classification;
}

export function createOperationContext(dbName, command, options = {}, clientOptions = {}) {
  const ambient = getMongoContext() || {};
  const operationId = options.operationId || ambient.operationId || nextOperationId();
  const legacyRequestId = options.requestId ?? ambient.requestId;
  const wireRequestId = Number.isInteger(options.wireRequestId)
    ? options.wireRequestId
    : Number.isInteger(legacyRequestId) ? legacyRequestId : undefined;
  const correlationId = options.correlationId || ambient.correlationId
    || (legacyRequestId != null && !Number.isInteger(legacyRequestId) ? String(legacyRequestId) : null);
  const traceId = options.traceId || ambient.traceId || null;
  const spanId = options.spanId || ambient.spanId || null;
  const tenantId = options.tenantId ?? ambient.tenantId ?? null;
  const session = options.session ?? ambient.session ?? null;
  const deadline = Deadline.from({
    ...options,
    deadline: options.deadline || ambient.deadline,
    signal: options.signal || ambient.signal,
    operationId,
  }, clientOptions.timeoutMS || 0);
  const classification = classifyCommand(command, {
    ...options,
    commandDescriptorRegistry: options.commandDescriptorRegistry || clientOptions.commandDescriptorRegistry || clientOptions.commandDescriptors,
  });

  const context = {
    __rawMongoOperationContext: true,
    operationId,
    correlationId,
    traceId,
    spanId,
    tenantId,
    wireRequestId,
    legacyRequestId: legacyRequestId ?? null,
    dbName,
    command,
    commandName: classification.name,
    commandDescriptor: classification.descriptor || null,
    classification,
    session,
    deadline,
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? clientOptions.serverSelectionTimeoutMS,
    waitQueueTimeoutMS: options.waitQueueTimeoutMS ?? clientOptions.waitQueueTimeoutMS,
    socketTimeoutMS: options.socketTimeoutMS ?? clientOptions.socketTimeoutMS,
    readPreference: options.readPreference ?? clientOptions.readPreference ?? 'primary',
    readConcern: options.readConcern ?? clientOptions.readConcern,
    writeConcern: options.writeConcern ?? clientOptions.writeConcern,
    profile: options.profile || clientOptions.profile || 'compat',
    options,
    retryHistory: [],
    retryBudget: options.retryBudget || null,
    retryableWriteTxnNumber: null,
    statementIds: classification.statementIds,
    selectedServer: options.server || options.pinnedServer || null,
    connection: null,
    phase: 'created',
    delivery: 'notAdmitted',
  };
  context.execution = new OperationExecutionRecord(context, {
    historyLimit: options.operationHistoryLimit ?? clientOptions.operationHistoryLimit,
  });
  return context;
}
