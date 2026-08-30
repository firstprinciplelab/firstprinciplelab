import test from 'node:test';
import assert from 'node:assert/strict';
import definition from '../../app/Studio/Definitions/StudioEngagementWorkflowV1.js';

test('Studio workflow preserves the complete governed path', () => {
  const required = [
    'INQUIRY_RECEIVED', 'QUALIFICATION', 'DISCOVERY', 'REQUIREMENTS',
    'ARCHITECTURE', 'RISK_REVIEW', 'PROPOSAL', 'AGREEMENT', 'ENGINEERING',
    'QUALITY_VALIDATION', 'CLIENT_REVIEW', 'PRODUCTION_APPROVAL', 'DELIVERY',
    'SUPPORT', 'RETROSPECTIVE', 'SANITIZATION_REVIEW', 'RESEARCH_INPUT', 'CLOSED',
  ];
  for (const state of required) assert.ok(definition.states.includes(state), state);
  assert.equal(definition.initialState, 'INQUIRY_RECEIVED');
  assert.ok(definition.transitions.some((item) => item.id === 'client_approve'));
  assert.ok(definition.transitions.some((item) => item.id === 'create_research_input'));
  assert.match(definition.fingerprint, /^[a-f0-9]{64}$/);
});
