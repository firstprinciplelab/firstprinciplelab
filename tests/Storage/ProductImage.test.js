'use strict';
import test from 'node:test'; import assert from 'node:assert/strict'; import ProductImage from '../../app/Storage/Assets/Images/ProductImage.js';
test('ProductImage declares safe public image policy', () => { const definition = new ProductImage({ productId: '42', filename: 'image.png' }).describe(); assert.equal(definition.type, 'image'); assert.equal(definition.visibility, 'public'); assert.equal(definition.policy.rejectMimeMismatch, true); });
