import { User } from '#models/User.js';

export class AuthController {
    
    // LOGIN
    async login(req, res) {
        const { email, password } = req.body;
        
        // 1. Find User
        const user = await User.query().where('email', '=', email).first();
        
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // 2. Verify Password (Securely)
        const isValid = await user.verifyPassword(password);
        
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // 3. Set Session (Enables curl -c and Browser login)
        // This writes to the server-side store and sets the 'Set-Cookie' header
        if (req.session) {
            req.session.user_id = user._id.toString();
        }

        // 4. Generate Token (Hybrid support for API clients)
        const jwt = req.app.resolve('jwt.signer');
        const token = await jwt.sign({
            sub: user._id.toString(),
            name: user.name
        });

        // Return user info and token
        return res.json({ 
            message: 'Login successful',
            user: { id: user._id, name: user.name, email: user.email },
            token 
        });
    }

    // REGISTER
    async register(req, res) {
        const { name, email, password } = req.body;

        const existing = await User.query().where('email', '=', email).first();
        
        if (existing) {
            return res.status(409).json({ error: 'Email already in use' });
        }

        // Password will be automatically hashed by User.save() override
        const user = await User.create({ name, email, password });

        // Auto-login on register (Set Session)
        if (req.session) {
            req.session.user_id = user._id.toString();
        }

        return res.status(201).json({ 
            message: 'Registration successful!', 
            user: { id: user._id, name: user.name, email: user.email } 
        });
    }

    // LOGOUT
    async logout(req, res) {
        if (req.session) {
            // Destroys session in store and clears cookie
            await req.session.destroy(); 
        }
        return res.json({ message: 'Logged out successfully' });
    }

    // CURRENT USER (Protected Route Helper)
    async me(req, res) {


        return res.json({ 
            message: 'You are authenticated', 
            user: req.user 
        });
    }
}