'use strict';
export class InvitationOutboxSource {
  constructor(repository,delivery,options={}){this.repository=repository;this.delivery=delivery;this.id=options.id||'onboarding';}
  claim(options){return this.repository.claimOutbox(options);}
  async handle(record){return await this.delivery.deliver(record);}
  complete(record,owner,fence){return this.repository.completeOutbox(record.id,owner,fence);}
  retry(record,owner,fence,error,nextAttemptAt){return this.repository.retryOutbox(record.id,owner,fence,error,nextAttemptAt);}
  deadLetter(record,owner,fence,error){return this.repository.deadLetterOutbox(record.id,owner,fence,error);}
  diagnostics(){return this.repository.diagnostics();}
}
export default InvitationOutboxSource;
