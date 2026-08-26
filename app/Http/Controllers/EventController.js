import { UserRegistered } from '#Events/UserRegistered.js';

export class EventController {
    // Inject the Event Dispatcher
    static dependencies = ['events', 'db'];

    constructor(events, db) {
        this.events = events;
        this.db = db;
    }

    async register(req, res) {
        // 1. Create User Logic
        const user = { id: 101, name: 'John Doe', email: 'john@example.com' };
        // await this.db.users.insert(user);

        console.log('[Controller] User created. Dispatching event...');

        // 2. Dispatch the Event
        // The Dispatcher extracts the name "UserRegistered" automatically.
        this.events.dispatch(new UserRegistered(user));

        return res.json({ message: 'User registered!' });
    }
}