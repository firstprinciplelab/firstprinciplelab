'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import LessonVideo from '../../app/Storage/Assets/Videos/LessonVideo.js';
test('LessonVideo requires tenant and encryption', () => { const definition = new LessonVideo({ lessonId: '7', filename: 'lesson.mp4', tenantId: 'tenant-a' }).describe(); assert.equal(definition.policy.requireEncryption, true); assert.equal(definition.policy.requireTenant, true); });
