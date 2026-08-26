'use strict';
import { EditorWorkflowContract } from '#editor';
export default class EditorialWorkflow extends EditorWorkflowContract {
  constructor() { super({ initial: 'draft', publishStates: ['approved'], requireReason: true }); }
}
