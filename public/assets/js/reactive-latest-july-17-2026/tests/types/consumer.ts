import createRuntime, {
  createReactiveRuntime, runtime, signal, computed, effect, AssetManifest, AssetManager,
  route, createEnterpriseRouter, defineComponent, mountEnterprise, HttpClient, createResource,
  LiveConnection, ReactiveSecurityPolicy, MorphCoordinator, HydrationManifest, SsrRuntime,
} from 'rawnode-reactive';

const count = signal(0);
const doubled = computed(() => count() * 2);
effect(() => doubled());
count.set(1);

const app = createReactiveRuntime({ profile: 'strict', buildId: 'test' });
app.signal('value', { name: 'named' });
app.scope('page').defer(() => {});

const manifest = new AssetManifest([{ id: 'page', type: 'style', url: '/page.css' }]);
new AssetManager({ manifest });

const page = route('/users/:id').name('users.show').where('id', /\d+/).assets('page').build();
const router = createEnterpriseRouter({ runtime: app, routes: [page] });
router.url('users.show', { id: 1 });

const Counter = defineComponent<{ count: number }>({ name: 'Counter', props: { count: { type: Number, required: true } }, render: ({ props }) => String(props.count) });
void mountEnterprise(Counter, document.body, { count: 1 }, { runtime: app });

const http = new HttpClient('/api');
void http.get('/users', { parse: 'json' });
const resource = createResource(async () => 1);
void resource.load();
new LiveConnection({ url: 'ws://localhost/live', enterprise: true });
new ReactiveSecurityPolicy({ profile: 'strict' });
new MorphCoordinator();
new HydrationManifest().add({ component: 'Counter' });
new SsrRuntime({ runtime: app });
void createRuntime;
void runtime().profile('test');
