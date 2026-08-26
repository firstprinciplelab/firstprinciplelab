export class WorkflowError extends Error{constructor(message,code='ERR_EDITOR_WORKFLOW',details={}){super(message);this.name='WorkflowError';this.code=code;this.details=details;}}
export const DEFAULT_EDITORIAL_TRANSITIONS=Object.freeze({
 draft:['in_review','archived'],in_review:['draft','approved','changes_requested','archived'],changes_requested:['draft','in_review','archived'],approved:['published','draft','archived'],published:['archived','draft'],archived:['draft'],
});
export class EditorialWorkflow{
 constructor({transitions=DEFAULT_EDITORIAL_TRANSITIONS,authorize=async()=>true,repository=null,events=null,clock=()=>new Date().toISOString()}={}){this.transitions=transitions;this.authorize=authorize;this.repository=repository;this.events=events;this.clock=clock;}
 canTransition(from,to){return (this.transitions[from]??[]).includes(to);}
 async transition(document,{to,actor,reason=null,expectedVersion=null}={}){
  const from=document.workflow?.state??'draft';if(!this.canTransition(from,to))throw new WorkflowError(`Cannot transition from "${from}" to "${to}".`,'ERR_EDITOR_WORKFLOW_TRANSITION',{from,to});
  if(!await this.authorize(`workflow.${to}`,actor,document))throw new WorkflowError('Workflow transition is forbidden.','ERR_EDITOR_WORKFLOW_FORBIDDEN');
  if(expectedVersion!==null&&document.version!==expectedVersion)throw new WorkflowError('Document version changed.','ERR_EDITOR_WORKFLOW_CONFLICT',{expectedVersion,actualVersion:document.version});
  const stamp=this.clock();const entry={from,to,actorId:actor?.id??actor?.userId??null,reason,timestamp:stamp};
  const next={...document,workflow:{state:to,updatedAt:stamp,history:[...(document.workflow?.history??[]),entry]}};
  const saved=this.repository?await this.repository.put(next,{expectedVersion}):next;await this.events?.emit?.('editor.workflow.transitioned',{document:saved,entry});return saved;
 }
}
