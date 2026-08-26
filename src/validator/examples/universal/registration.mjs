import { Rule, Schema, UniversalValidatorManager } from '../../src/universal/index.mjs';

const schema = Schema.object({
  email: Rule.string().required().email().trim().lower(),
  age: Rule.integer().required().min(13).coerce(),
  password: Rule.string().required().minLength(12).sensitive(),
  password_confirmation: Rule.string().same('password'),
}).id('users.register').version('1.0.0').strict();

const validator = new UniversalValidatorManager({ profile: 'strict', target: 'node' });
const result = await validator.validateAsync(schema, {
  email: ' PERSON@EXAMPLE.COM ',
  age: '18',
  password: 'correct horse battery staple',
  password_confirmation: 'correct horse battery staple',
});

console.log(result.toJSON());
await validator.close();
