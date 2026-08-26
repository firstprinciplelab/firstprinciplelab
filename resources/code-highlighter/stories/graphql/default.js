'use strict';
import { CodeStoryDefinition } from '../../../../src/code-highlighter/studio/enterprise/contracts.js';
export default class GraphQLStory extends CodeStoryDefinition { static id='graphql:default'; static target='graphql'; static language='graphql'; static source='query User { user { id name } }'; }
