import { LiveComponent } from './LiveComponent.js';

export class Counter extends LiveComponent {
    // Container-aware dependencies [cite: 1426, 1473]
    static dependencies = ['view', 'live.state'];

    constructor(view, stateStore) {
        super(view, stateStore);
        // Initial state for the counter
        this.state = { 
            count: 0,
            lastAction: 'None'
        };
    }

    /**
     * Triggered by rn-click="increment"
     */
  

    /**
     * Now accepts an 'amount' parameter from the view
     */
    async increment(amount = 1) {
        this.state.count += Number(amount);
        this.state.lastAction = `Added ${amount}`;
        await this.persist();
    }

    /**
     * Triggered by rn-click="decrement"
     */
    async decrement() {
        this.state.count--;
        this.state.lastAction = 'Decremented';
        await this.persist();
    }
}