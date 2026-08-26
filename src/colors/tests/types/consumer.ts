import Colors, {
  createColors,
  ColorsRuntime,
  ColorsServiceProvider,
  ColorsDoctorCommand,
  ColorLogFormatter,
  createColorsFrameworkCommands,
  type ColorsOptions,
  type RawNodeColors,
  type PluginContext,
  wrap as wrapManaged,
} from 'rawnode-colors';
import { createColors as createCoreColors, CompatibilityRegistry } from 'rawnode-colors/core';
import { TerminalSession, TerminalWriter, type WritableLike } from 'rawnode-colors/terminal';
import { ProgressBar, Spinner, Table, Box, Dashboard } from 'rawnode-colors/components';
import { ThemeRegistry } from 'rawnode-colors/themes';
import { PluginManager, HookBus } from 'rawnode-colors/plugins';
import { MemoryTTY, FakeClock } from 'rawnode-colors/testing';
import { AnsiRenderer, PlainRenderer, HtmlRenderer, TokenRenderer } from 'rawnode-colors/renderers';
import { ColorsMetrics, formatPrometheus } from 'rawnode-colors/observability';
import { TerminalSecurityPolicy, TrustedAnsi } from 'rawnode-colors/security';
import { DataSource, DataSourceRegistry, HttpDataSource, HttpJsonDataSource } from 'rawnode-colors/data-sources';
import { createColorLogFormatter } from 'rawnode-colors/integrations';
import config from 'rawnode-colors/config';

const options: ColorsOptions = { profile: 'safe', forcedLevel: 3, legacy: true };
const colors: RawNodeColors = createColors(options);
const coreColors: RawNodeColors = createCoreColors({ profile: 'strict', legacy: false });
const styled: string = Colors.bold.red('typed');
const legacyWrapped: string = Colors.wrap('typed text', 5);
const managedWrapped: string[] = wrapManaged('typed text', 5);
const compiled = colors.bold.blue.compile({ level: 3 });
compiled.apply(styled);
const fragment = colors.fragment('hello', colors.text('world'));
colors.render(fragment, { target: 'ansi' });
colors.render(fragment, { target: 'tokens' });

const tty = new MemoryTTY({ isTTY: true, columns: 80 });
const writable: WritableLike = tty;
const writer = new TerminalWriter(writable);
void writer.write('typed');
const session = new TerminalSession({ stream: tty, handleSignals: false });
void session.dispose({ flush: true, throwOnError: false }).then((result) => result.disposed);

const runtime: ColorsRuntime = colors.runtime;
void runtime.close({ throwOnError: false }).then((result) => result.closed);
new CompatibilityRegistry().capture(colors);
new ColorsServiceProvider({});
new ColorsDoctorCommand({});
createColorsFrameworkCommands(colors);
new ColorLogFormatter(colors).format({ level: 'info', message: 'hello' });
createColorLogFormatter(colors)({ level: 'info', message: 'hello' });

const hooks = new HookBus();
const plugins = new PluginManager(runtime);
plugins.use({
  name: 'typed',
  priority: 10,
  register(context: PluginContext) {
    context.alias('brand', context.colors.magenta.bold);
    context.registerRenderer('custom', { render: (value: unknown) => String(value) });
    context.registerDataSource('typed', async () => ({ ok: true }));
    return () => undefined;
  },
});
hooks.on('typed', () => undefined, { priority: 1 });

const themes = new ThemeRegistry(runtime);
themes.define('typed', { info: ['cyan'] });
themes.remove('typed');

const typedProgress = new ProgressBar(session, { total: 10 });
const typedProgressResult: string | Promise<unknown> = typedProgress.increment();
void typedProgressResult;
const typedSpinner = new Spinner(session, { text: 'x' });
const spinnerError: string | null = typedSpinner.snapshot().lastError?.message ?? null;
void spinnerError;
new Table(session, [['x']]);
new Box(session, 'x');
new Dashboard(session);

new AnsiRenderer(runtime);
new PlainRenderer(runtime);
new HtmlRenderer(runtime);
new TokenRenderer(runtime);
const metrics = new ColorsMetrics();
formatPrometheus(metrics.snapshot());
new TerminalSecurityPolicy({ mode: 'safe' });
new TrustedAnsi('\u001b[31mx');

class TypedSource extends DataSource<number> {
  async read(): Promise<number> { return 1; }
}
const registry = new DataSourceRegistry();
registry.set('typed', new TypedSource());
void registry.remove('typed', { close: true });
new HttpDataSource({ timeoutMs: 1000 });
new HttpJsonDataSource<{ ok: boolean }>({ url: 'https://example.invalid' });
new FakeClock();

const configured: ColorsOptions = config;
void configured;
void coreColors;
void runtime;
void legacyWrapped;
void managedWrapped;
