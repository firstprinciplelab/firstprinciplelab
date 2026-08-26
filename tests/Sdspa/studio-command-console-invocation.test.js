'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createSdspaStudioCommands,
} from '../../src/sdspa/studio/console/SdspaStudioCommands.js';

import {
  LegacyCommandAdapter,
} from '../../src/console/execution/LegacyCommandAdapter.js';

import {
  CommandInput,
} from '../../src/console/input/CommandInput.js';

import {
  CommandDescriptor,
} from '../../src/console/contracts/CommandDescriptor.js';

test(
  'SDSPA generators receive the complete Console payload and IO contract',
  async () => {
    const calls = [];

    const manager = {
      async generate(kind, name, options) {
        calls.push({ kind, name, options });

        return {
          ok: true,
          kind,
          name,
          options,
        };
      },
    };

    const command =
      createSdspaStudioCommands({ manager })
        .find((entry) => entry.name === 'make:sdspa-page');

    assert.ok(command);
    assert.equal(command.invocation, 'object-io');
    assert.equal(command.meta.invocation, 'object-io');

    const input = CommandInput.parse(
      command.signature,
      [
        'make:sdspa-page',
        'AccountSettings',
        '--format=markdown',
      ],
      {
        includesCommand: true,
        validateRequiredArguments: true,
        rejectUnknownOptions: true,
        rejectExtraArguments: true,
      },
    );

    const descriptor = {
      meta: new CommandDescriptor(command),
    };

    const io = {
      legacyConsole() {
        return {
          json() {},
          writeJson() {},
          line() {},
          info() {},
        };
      },
    };

    const adapter = new LegacyCommandAdapter({
      legacyHandlerArguments: true,
    });

    const result = await adapter.invoke(
      command,
      {
        input,
        descriptor,
        io,
      },
    );

    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].kind, 'page');
    assert.equal(calls[0].name, 'AccountSettings');
    assert.equal(calls[0].options.format, 'markdown');
    assert.equal(calls[0].options.markdown, true);
    assert.equal(calls[0].options.docs, false);
  },
);
