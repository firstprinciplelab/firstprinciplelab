/** Deterministic operational rebase for protocol-v3 block operations. */
export class RebaseConflictError extends Error {
  constructor(message, details={}) { super(message); this.name='RebaseConflictError'; this.code='ERR_EDITOR_REBASE'; this.details=details; }
}

const identity=(op)=>String(op.opId??op.transactionId??`${op.clientId??''}:${op.sequence??0}`);
const sameParent=(a,b)=>(a.parentId??null)===(b.parentId??null);

function isTargeting(op,id){return op.blockId===id||op.targetId===id;}
function clone(op){return {...op};}

/**
 * Transforms `local` so it can be applied after `remote`.
 * Null means the local operation is causally obsolete, not an error.
 */
export function transformOperation(local,remote){
  if(!local||!remote)return local;
  const next=clone(local);

  if(remote.type==='block.remove'){
    if(isTargeting(next,remote.blockId)||next.parentId===remote.blockId)return null;
  }

  if(next.type==='block.insert'&&remote.type==='block.insert'&&sameParent(next,remote)){
    const li=Number.isSafeInteger(next.index)?next.index:Number.MAX_SAFE_INTEGER;
    const ri=Number.isSafeInteger(remote.index)?remote.index:Number.MAX_SAFE_INTEGER;
    if(ri<li||(ri===li&&identity(remote).localeCompare(identity(next))<0))next.index=li+1;
  }

  if(next.type==='block.insert'&&remote.type==='block.remove'&&sameParent(next,remote)){
    const ri=remote.index;
    if(Number.isSafeInteger(ri)&&Number.isSafeInteger(next.index)&&ri<next.index)next.index-=1;
  }

  if(next.type==='block.move'&&remote.type==='block.move'&&next.blockId===remote.blockId){
    // Last-writer ordering is deterministic, independent of arrival order.
    if(identity(remote).localeCompare(identity(next))>=0)return null;
  }

  if(next.type==='text.replace'&&remote.type==='text.replace'&&next.blockId===remote.blockId){
    const localFrom=next.from??0; const localTo=next.to??localFrom;
    const remoteFrom=remote.from??0; const remoteTo=remote.to??remoteFrom;
    const remoteDelta=String(remote.text??'').length-(remoteTo-remoteFrom);
    if(remoteTo<=localFrom){next.from=localFrom+remoteDelta;next.to=localTo+remoteDelta;}
    else if(remoteFrom>=localTo){/* no-op */}
    else {
      // Overlap: preserve both edits using stable transaction ordering.
      if(identity(remote).localeCompare(identity(next))<0){
        const anchor=Math.min(remoteFrom,localFrom)+String(remote.text??'').length;
        next.from=anchor;next.to=Math.max(anchor,localTo+remoteDelta);
      } else {
        next.from=Math.min(localFrom,remoteFrom);next.to=Math.max(next.from,remoteFrom);
      }
    }
  }

  return next;
}

export function rebaseOperations(localOperations,remoteOperations){
  let rebased=localOperations.map(clone);
  const dropped=[];
  for(const remote of remoteOperations){
    const next=[];
    for(const local of rebased){
      const transformed=transformOperation(local,remote);
      if(transformed)next.push(transformed);else dropped.push({local,remote,reason:'causally-obsolete'});
    }
    rebased=next;
  }
  return {operations:rebased,dropped};
}

export class RebaseEngine {
  rebase(transaction,remoteTransactions){
    const remotes=remoteTransactions.flatMap((tx)=>tx.operations??[]);
    const result=rebaseOperations(transaction.operations??[],remotes);
    return { ...transaction, baseVersion:Math.max(transaction.baseVersion??0,...remoteTransactions.map((x)=>x.version??x.baseVersion??0)), operations:result.operations, rebase:{dropped:result.dropped} };
  }
}
