'use strict';
export class CollaborationInspector { constructor(options={}){this.collaboration=options.collaboration;} snapshot(){return this.collaboration.snapshot();} stateAt(sessionId,clock){return this.collaboration.stateAt(sessionId,clock);} } export default CollaborationInspector;
