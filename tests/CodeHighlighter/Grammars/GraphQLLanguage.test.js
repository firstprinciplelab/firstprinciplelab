'use strict';
import test from 'node:test';import assert from 'node:assert/strict';import GraphQLLanguage from '../../../app/CodeHighlighter/Languages/GraphQLLanguage.js';test('GraphQL conserves source',()=>{const source='query User { user { id } }';assert.equal(GraphQLLanguage.tokenize(source).map((token)=>token.value).join(''),source);});
