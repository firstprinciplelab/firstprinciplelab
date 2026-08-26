import api, {
  Rule as EnterpriseRule,
  Schema as EnterpriseSchema,
  ValidatorManager,
  ValidatorManifestManager,
  ValidatorStudioManager,
  ValidationTransportBridge,
} from 'validator';
import {
  Rule,
  Schema,
  UniversalValidatorManager,
} from 'validator/universal';
import BrowserValidationRuntime, { installBrowserValidator } from 'validator/browser';

async function exercise(): Promise<void> {
  const schema = Schema.object({
    email: Rule.string().required().email().trim(),
    age: Rule.integer().min(13).coerce(),
  });
  const universal = new UniversalValidatorManager();
  const result = await universal.validateAsync(schema, { email: 'a@example.com', age: '18' });
  result.validated();

  const enterpriseSchema = EnterpriseSchema.object({
    name: EnterpriseRule.string().required(),
  });
  const enterprise = new ValidatorManager({ profile: 'strict' });
  enterprise.compile(enterpriseSchema);

  const manifests = new ValidatorManifestManager({ manager: enterprise });
  manifests.register('users.create', enterpriseSchema);
  manifests.build();

  const studio = new ValidatorStudioManager({ manager: enterprise, manifest: manifests });
  void studio;

  const BrowserRuntimeType: typeof BrowserValidationRuntime = BrowserValidationRuntime;
  void BrowserRuntimeType;
  void installBrowserValidator;
  void ValidationTransportBridge;
  void api;

  await universal.close();
  await enterprise.close();
}
void exercise;
