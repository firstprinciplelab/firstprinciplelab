'use strict';
import { VisualTransitionGraph } from './VisualTransitionGraph.js';
import { SharedElementRegistry } from './SharedElementRegistry.js';
import { TransitionTransaction, TRANSITION_TRANSACTION_STATE } from './TransitionTransaction.js';
import { TransitionInterruptionManager } from './TransitionInterruptionManager.js';
import { TransitionRecoveryManager } from './TransitionRecoveryManager.js';
import { NavigationVisualState } from './NavigationVisualState.js';
import { deepFreeze } from '../intelligence/support.js';
export class VisualContinuityManager { constructor(options = {}) { this.graph = options.graph || new VisualTransitionGraph(options); this.shared = options.shared || new SharedElementRegistry(options); this.interruptions = options.interruptions || new TransitionInterruptionManager(options); this.recovery = options.recovery || new TransitionRecoveryManager(options); this.navigation = options.navigation || new NavigationVisualState(options); this.capture = options.capture || null; this.leave = options.leave || null; this.commit = options.commit || null; this.enter = options.enter || null; this.transactions = new Map(); }
  define(input) { return this.graph.register(input); }
  transition(from, to = null, context = {}) {
    if (from && typeof from === 'object') {
      const input = from;
      return this.run(input.from, input.to, input);
    }
    return this.run(from, to, context);
  }
  async run(from, to, context = {}) { const definition = context.definition || this.graph.resolve(from, to, context); const transaction = new TransitionTransaction({ from, to, definition }); this.transactions.set(transaction.id, transaction); this.interruptions.begin(context.key || 'navigation', transaction, definition?.options?.interrupt); try { const source = await (context.capture || this.capture)?.('source', context); transaction.capture(source || null); if (context.skipMotion !== true && definition?.leave) { transaction.transition(TRANSITION_TRANSACTION_STATE.LEAVING); await (context.leave || this.leave)?.(definition.leave, transaction, context); } transaction.transition(TRANSITION_TRANSACTION_STATE.COMMITTING); await (context.commit || this.commit)?.(transaction, context); transaction.destination = await (context.capture || this.capture)?.('destination', context); transaction.transition(TRANSITION_TRANSACTION_STATE.ENTERING); if (context.skipMotion !== true && definition?.enter) await (context.enter || this.enter)?.(definition.enter, transaction, context); transaction.transition(TRANSITION_TRANSACTION_STATE.COMPLETED); if (to) this.navigation.set(to, transaction.destination); return transaction.snapshot(); } catch (error) { transaction.error = error; if (transaction.state !== TRANSITION_TRANSACTION_STATE.CANCELLED && transaction.state !== TRANSITION_TRANSACTION_STATE.ROLLED_BACK) { try { transaction.transition(TRANSITION_TRANSACTION_STATE.FAILED, { error: error.message }); } catch {} try { await this.recovery.recover(transaction, context); transaction.transition(TRANSITION_TRANSACTION_STATE.ROLLED_BACK); } catch {} } throw error; } finally { this.interruptions.complete(context.key || 'navigation', transaction); } }
  snapshot() { return deepFreeze({ graph: this.graph.snapshot(), shared: this.shared.snapshot(), interruptions: this.interruptions.snapshot(), navigation: this.navigation.snapshot(), recent: [...this.transactions.values()].slice(-100).map((transaction) => transaction.snapshot()) }); }
}
export default VisualContinuityManager;
