import MongoClient, {
  Collection,
  DestructiveIntent,
  FieldProtector,
  Model,
  QueryAst,
  RawMongoAuditChain,
  RawMongoAuditLedger,
  RawMongoManager,
  RawMongoTypeGenerator,
  RawMongoHealthCommand,
  ResourceBudget,
  SchemaManifest,
  WritePlan,
} from 'rawnode-rawmongo';
import { OperationExecutionRecord } from 'rawnode-rawmongo/enterprise';

interface UserDocument {
  _id?: string;
  tenant_id: string;
  email: string;
  visits: number;
}

class User extends Model<UserDocument> {
  static override tenantKey = 'tenant_id';
  static override versionKey = 'version';
}

const client = new MongoClient('mongodb://127.0.0.1/app', { profile: 'enterprise', segmentedWire: true });
const users: Collection<UserDocument> = client.db('app').collection<UserDocument>('users');
const plan: WritePlan<UserDocument> = users.write({ tenant_id: 't1' }).set('email', 'a@example.test').increment('visits');
const compiled = plan.compile();
compiled.fingerprint satisfies string;
const intent = new DestructiveIntent({ reason: 'retention cleanup', actor: 'test', operation: 'updateMany', namespace: 'app.users' });
users.write({}).allowAll(intent.reason, { actor: intent.actor ?? undefined }).set('visits', 0);
const protector = new FieldProtector({ secret: new Uint8Array(32), keyId: 'primary' });
protector.decrypt(protector.encrypt('secret', { path: 'email', tenantId: 't1' }), { path: 'email', tenantId: 't1' });
const budget = new ResourceBudget({ name: 'test', limitBytes: 1024 });
budget.reserve(128).release();
new OperationExecutionRecord({ operationId: 'op', phase: 'created' }).snapshot();
const auditChain = new RawMongoAuditChain({ secret: new Uint8Array(32), keyId: 'audit-primary' });
const auditLedger = new RawMongoAuditLedger(client, { chain: auditChain });
auditLedger.snapshot();
new QueryAst({ collection: 'users', predicate: { tenant_id: 't1' } }).compile();
SchemaManifest.compile({ collections: [] }).toJSON();
const manager = new RawMongoManager({ defaultConnection: 'default' }).add('default', client);
manager.model(User);

const typeGenerator = new RawMongoTypeGenerator({ root: '/tmp/rawmongo-types' });
typeGenerator.generate(User);
new RawMongoHealthCommand(client).handle({ deep: false });
