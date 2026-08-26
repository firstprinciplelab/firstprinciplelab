import rawnodeHttp, {
  Router,
  HttpError,
  RequestContextManager,
  type RawRequest,
  type RawResponse,
  type Application,
} from 'rawnode-http-server';

const app: Application = rawnodeHttp({ profile: 'enterprise' });
app.get('/users/:id', (req: RawRequest<{ id: string }>, res: RawResponse) => {
  return res.json({ id: req.params.id });
}).name('users.show').whereUuid('id');

const router = Router({ mergeParams: true });
router.group({ prefix: '/api', name: 'api.' }, (group) => {
  group.get('/health', (_req, res) => res.ok());
});

const context = new RequestContextManager({ enabled: true });
void context.activeCount();
void new HttpError('invalid', { status: 400, code: 'INVALID' });
void app.url('users.show', { id: 'ecf47a44-f76d-4c3d-9c21-3dc9943ef1ca' });
