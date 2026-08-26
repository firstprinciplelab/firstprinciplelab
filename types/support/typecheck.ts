import SupportManager, {
  Auth,
  Conditionable,
  FACADE_METADATA,
  Facade,
  FacadeRegistry,
  Fluent,
  Hash,
  HttpMiddlewareAdapter,
  Jwt,
  Macroable,
  MiddlewareCompiler,
  Pipeline,
  PipelineExecutor,
  PipelineRegistry,
  SupportConfiguration,
  SupportContextManager,
  SupportExecutionContext,
  SupportFlightRecorder,
  SupportHealth,
  SupportHookBus,
  SUPPORT_COMMANDS,
  SUPPORT_COMPATIBILITY_PROFILES,
  Tappable,
  applyMacroable,
  createPipelineContext,
  createSupport,
  dataGet,
  dataSet,
  defaultFacadeRegistry,
  defineFacade,
  getFacadeApplication,
  isPipelineContext,
  isSupportContext,
  macro,
  resolveSupportCompatibilityProfile,
  supportError,
  withTimeout,
} from '#support';
import { createPipelineHarness, createSupportTestApplication } from '#support/testing';

const app = {};
Facade.setApplication(app);
Hash.configure({ diagnostics: true }, { app });
Hash.setRuntime(null, { app });
Hash.manager({ app });
Jwt.configure({ validateHeader: true }, { app });
Jwt.setSecret('type-check-secret', { app });
Jwt.status({ app });

const configuration = new SupportConfiguration({ profile: 'enterprise' });
const manager: SupportManager = createSupport({ configuration });
const pipeline = new Pipeline<{ id: string }>(null).send({ id: '1' }).through([]);
const compiler = new MiddlewareCompiler(null);
const adapter = new HttpMiddlewareAdapter(null);
const executor = new PipelineExecutor();
const registry = new PipelineRegistry();
const plan = registry.register('types', [], (context) => context.passable);
const context = createPipelineContext({ passable: { id: '1' } });
const supportContext = new SupportExecutionContext({ app, values: { id: 1 } });
const contexts = new SupportContextManager();
const hooks = new SupportHookBus();
const recorder = new SupportFlightRecorder();
const health = new SupportHealth(manager);
const facades = new FacadeRegistry();
const Dynamic = defineFacade('Dynamic', 'dynamic');
const fluent = new Fluent({ nested: { value: 1 } }).set('safe.path', true).only(['nested']);
const conditionable = new Conditionable().when(true, (value) => value);
const tappable = new Tappable().tap(() => {});
class M extends Macroable {}
macro(M, 'hello', () => 'world');
applyMacroable(class Example {});

void pipeline;
void compiler;
void adapter;
void executor;
void plan;
void context;
void supportContext;
void contexts;
void hooks;
void recorder;
void health;
void facades;
void Dynamic;
void fluent;
void conditionable;
void tappable;
void M;
void Auth;
void FACADE_METADATA;
void defaultFacadeRegistry;
void getFacadeApplication();
void isPipelineContext(context);
void isSupportContext(supportContext);
void dataGet({ a: 1 }, 'a');
void dataSet({}, 'a.b', 1);
void withTimeout(Promise.resolve(true), 100);
void resolveSupportCompatibilityProfile('enterprise');
void supportError('SupportError', 'type-check');
void SUPPORT_COMMANDS;
void SUPPORT_COMPATIBILITY_PROFILES;

const harness = createPipelineHarness([]);
const testApplication = createSupportTestApplication();
void harness;
void testApplication;
void manager;
void SupportManager;
