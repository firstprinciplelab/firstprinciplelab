import { User } from '#models/User.js';

export class UserController {
    async index(req, res) {
        // Fluent Query Builder
        const users = await User.query()
            .select('name', 'email', 'created_at') 
            
            .orderBy('created_at', 'desc')
            .cache(60)
            .get();

        return res.json(users);
    }

    async store(req, res) {
        const user = new User(req.body);
        await user.save(); 
        return res.status(201).json(user);
    }
}