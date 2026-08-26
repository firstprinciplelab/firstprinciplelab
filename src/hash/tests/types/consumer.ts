import hash, { HashManager, PasswordVerificationResult } from 'rawnode-hash';
import { AuthHasherAdapter } from 'rawnode-hash/integrations';
import { createTestHash } from 'rawnode-hash/testing';
import { HashCalibrator, HashMigrationPlanner, validateHashConfig } from 'rawnode-hash';
import config, { assertHashConfig } from 'rawnode-hash/config';

const focused = hash();
const manager = new HashManager({ profile: 'balanced' });
const scoped = manager.forTenant('acme').profile('balanced');
const record: Promise<string> = scoped.make('secret');
const verified: Promise<PasswordVerificationResult> = record.then((value) => manager.verify('secret', value));
const digest = manager.digest({ b: 2, a: 1 }).using('sha256').as('hex').run();
const signature = manager.mac('key', 'data').using('sha256').as('hex').sign();
const adapter = new AuthHasherAdapter(manager);
const authResult: Promise<boolean> = record.then((value) => adapter.check('secret', value));
const testHash = createTestHash();
void focused; void verified; void digest; void signature; void authResult; void testHash;

const calibrator = new HashCalibrator(manager);
const migration = new HashMigrationPlanner(manager);
const validation = validateHashConfig(config);
assertHashConfig(config);
void calibrator; void migration; void validation;
