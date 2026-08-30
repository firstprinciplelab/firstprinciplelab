'use strict';
import test from 'node:test';import assert from 'node:assert/strict';import ConflictDeclaration from '../../app/Onboarding/Contracts/ConflictDeclaration.js';
test('blocking conflict states remain explicit',()=>{const base={id:'c1',organizationId:'o1',workflowInstanceId:'w1',subjectRevision:'r1',reviewerAccountId:'a1',declaredBy:'a1'};assert.equal(new ConflictDeclaration({...base,status:'NONE'}).blocks(),false);assert.equal(new ConflictDeclaration({...base,status:'POTENTIAL'}).blocks(),true);assert.equal(new ConflictDeclaration({...base,status:'RECUSED'}).blocks(),true);});
