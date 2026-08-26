'use strict';

import {
  EditorTransaction,
  RebaseEngine,
  rebaseOperations,
} from '../../_support/enterprise-source.js';

const local = new EditorTransaction({
  id: 'tx-local',
  clientId: 'client-a',
  baseVersion: 4,
  operations: [{ type: 'text.replace', blockId: 'p', from: 5, to: 5, text: ' local', transactionId: 'tx-local' }],
});
const remote = {
  id: 'tx-remote',
  clientId: 'client-b',
  version: 5,
  operations: [{ type: 'text.replace', blockId: 'p', from: 0, to: 0, text: 'remote ', transactionId: 'tx-remote' }],
};
const primitive = rebaseOperations(local.operations, remote.operations);
const rebased = new RebaseEngine().rebase(local, [remote]);
process.stdout.write(`${JSON.stringify({ primitive, rebased }, null, 2)}\n`);
