'use strict';

export const WORKFLOW_EVENTS = Object.freeze({
  TRANSITIONED: 'workflow:transitioned',
  TASK_CREATED: 'workflow:task-created',
  REVIEW_RECORDED: 'workflow:review-recorded',
  DECISION_RECORDED: 'workflow:decision-recorded',
  APPROVAL_RECORDED: 'workflow:approval-recorded',
  PUBLIC_PROJECTION_COMPILED: 'workflow:public-projection-compiled',
});

export default WORKFLOW_EVENTS;
