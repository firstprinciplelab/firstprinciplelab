'use strict';
import { CodeLanguageDefinition } from '#code-highlighter/studio/enterprise/contracts.js';
export default class GraphQLLanguage extends CodeLanguageDefinition { static id='graphql'; static aliases=Object.freeze(['gql']); static extensions=Object.freeze(['.graphql','.gql']); static mimeTypes=Object.freeze(['application/graphql']); static tokenize(source){const value=String(source??'');return value?[{type:'text',value}]:[];} }
