import { LiveComponent } from './LiveComponent.js';

export class Counter extends LiveComponent {
    async increment() {
        this.state.count++;
    }
    async decrement() {
        this.state.count--;
    }
}