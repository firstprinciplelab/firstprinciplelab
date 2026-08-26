'use strict';
import { CodePresetDefinition } from '#code-highlighter/studio/enterprise/contracts.js';
export default class DocumentationCodePreset extends CodePresetDefinition { static id='application-documentation'; static component='docs-code'; static theme='rawnode-auto'; static toolbar=Object.freeze(['copy','language']); }
