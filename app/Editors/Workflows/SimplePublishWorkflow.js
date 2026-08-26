'use strict';
import { EditorWorkflowContract } from '#editor';
export default class SimplePublishWorkflow extends EditorWorkflowContract {
  constructor() { super({ states: ['draft', 'published', 'archived'], initial: 'draft', transitions: { draft: ['published', 'archived'], published: ['draft', 'archived'], archived: ['draft'] }, publishStates: ['published'] }); }
}
