import test from 'node:test';
import assert from 'node:assert/strict';
import { studioClientPortalAcceptanceChecks } from '../../app/Operations/Commissioning/Studio/StudioClientPortalAcceptanceSuite.js';

test('Studio acceptance suite registers the complete hardening gate', () => {
  const checks = studioClientPortalAcceptanceChecks();
  const ids = checks.map((check) => check.id);
  for (const id of [
    'studio.environment', 'studio.persistence', 'studio.routes-security',
    'studio.client-actors', 'studio.client-projection-isolation',
    'studio.client-http-acceptance', 'studio.client-action-integrity',
    'studio.restart-durability', 'studio.recovery-readiness',
  ]) assert.ok(ids.includes(id), id);
});
