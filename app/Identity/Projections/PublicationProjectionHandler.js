'use strict';

import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';

async function compile(compiler, input) {
  for (const name of ['compile', 'compilePublication', 'build']) {
    if (typeof compiler?.[name] === 'function') return compiler[name](input);
  }
  throw new IdentityConfigurationError('The workflow public-projection compiler is not available.');
}

export default class PublicationProjectionHandler {
  constructor({ compiler, durableProjection }) { this.compiler = compiler; this.durableProjection = durableProjection; }

  async handle({ actor, instance, workflowDefinition, subject }) {
    if (instance?.state !== 'PUBLISHED') return { handled: false, reason: 'not-published' };
    const projection = await compile(this.compiler, { instance, workflowDefinition, subject });
    const persisted = await this.durableProjection.persist({
      actor, workflowInstanceId: instance.id,
      workflowDefinition: `${workflowDefinition.id}@${workflowDefinition.version}`,
      subjectId: subject.id, subjectRevisionId: subject.revisionId, projection,
    });
    return { handled: true, ...persisted };
  }
}
