import createClient, {
  RedisConfiguration,
  RedisDoctor,
  RedisContext,
  redisContext,
  codecs,
  createCluster,
  createSentinel,
  type RedisClient,
  type RedisReply,
} from 'rawnode-redis';

const context = new RedisContext();
redisContext.run({ requestId: 'req-1' }, () => context.get());

const config = new RedisConfiguration({ profile: 'enterprise', host: '127.0.0.1', protocol: 3 });
const client: RedisClient = createClient(config.value);
const cluster = createCluster([{ host: '127.0.0.1', port: 7000 }], { autoConnect: false });
const sentinel = createSentinel([{ host: '127.0.0.1', port: 26379 }], 'main', { autoConnect: false });

const reply: Promise<RedisReply> = client.sendCommand(['GET', 'key']);
const pipeline = client.pipeline();
pipeline.set('a', '1').get('a');
const transaction = client.multi().set('a', '1').get('a');
const namespace = client.namespace('tenant:42', { hashTag: 'tenant:42' });
const typed = namespace.withCodec(codecs.json<{ id: number }>());
const subscription = client.subscribeJSON<{ id: number }>('events', async (event) => { event.id; });
subscription.pause().resume();

void reply;
void pipeline.exec();
void transaction.exec();
void typed.set('user', { id: 42 });
void cluster.mgetAcrossSlots(['a', 'b']);
void sentinel.refreshTopology();
void new RedisDoctor({ client }).run(config.value);
