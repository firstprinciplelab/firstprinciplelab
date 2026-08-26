import {
  describe, test, expect, mock, fixture, defineConfig, HttpHarness, TestApplication,
  type TestContext, type RunSummary, type RawNodeTestPlugin,
} from 'rawnode-test';

const plugin: RawNodeTestPlugin = {
  name: 'typed-plugin',
  install(context) {
    context.onDispose(() => undefined);
    context.on('run:start', () => undefined);
  },
};

const config = defineConfig({
  concurrency: 'auto',
  isolation: 'file',
  timeouts: { test: '2s' },
  reporters: ['pretty', { name: 'json', options: { file: 'results.json' } }],
  fixtures: {
    account: { module: './tests/fixtures/account.mjs', export: 'accountFixture', scope: 'test' },
  },
  rawnode: {
    enabled: true,
    application: { module: './tests/create-app.mjs', export: 'createApplication' },
  },
  plugins: [plugin],
});

fixture<number>('answer', async () => 42);
describe('types', () => {
  test('works', async (context: TestContext<{ answer: number }>) => {
    const fn = mock.fn((value: number) => value + 1);
    expect(fn(1)).toBe(2);
    expect(await context.use('answer')).toBe(42);
    const clock = context.mock.useFakeTimers({ now: 0, maxCycles: 100 });
    await clock.runOnlyPendingAsync();
    context.mock.useRealTimers();
  }, { timeout: 1000, fixtures: ['answer'] });
});
void config;
void HttpHarness;
void TestApplication;
let summary: RunSummary | null = null;
void summary;
summary = {} as RunSummary;
void summary.reporters.failed;
