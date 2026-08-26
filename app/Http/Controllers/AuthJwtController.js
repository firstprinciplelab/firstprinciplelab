import { User } from "#models/User.js";

import jwt from "#src/jwt/index.js"; // Import our Facade
import { errors } from "#src/jwt/index.js";

const SECRET = process.env.JWT_SECRET || "super_secret_jwt_key";

import { getAuthenticatedUser } from "#src/http/middleware/getAuthenticatedUser.js";

export class AuthController {
    // LOGIN
    async login(req, res) {
        // const { email, password } = req.body;
        const { name, email, password } = req.body;

        // 1. Find User
        const user = await User.query().where("email", "=", email).first();

        if (!user) {
            return res.status(401).json({ error: "Invalid credentials" });
        }

        // 2. Verify Password (Securely)
        // Now using Scrypt/PBKDF2 via the User model helper
        const isValid = await user.verifyPassword(password);

        if (!isValid) {
            return res.status(401).json({ error: "Invalid credentials" });
        }

        // 3. Generate Token
        // ✅ Use the imported 'jwt' and 'SECRET' to ensure keys match
        const token = await jwt.sign(
            {
                sub: user._id.toString(),
                name: user.name,
                email: user.email,
            },
            SECRET
        );

        return res.json({ token });
    }

    // REGISTER
    async register(req, res) {
        const { name, email, password } = req.body;

        const existing = await User.query().where("email", "=", email).first();
        // 👇 DEBUG LOG
        if (existing) {
            console.log("CONFLICT: Found existing user in DB:", existing);
            return res.status(409).json({ error: "Email already in use" });
        }
        // Password will be automatically hashed by User.save() override!
        const user = await User.create({ name, email, password });

        return res.status(201).json({
            message: "User registered",
            user: { id: user._id, name: user.name, email: user.email }, // Don't return password
        });
    }

    async me(req, res) {
        try {
            // ✅ Retrieve the logged-in user
            const user = await getAuthenticatedUser(req, SECRET);
            const authUser = await User.findById(user.sub);

            res.json({
                message: `Hello`,
                user: authUser,
            });
        } catch (err) {
            // ❌ Handle Auth Errors
            // Use the imported 'errors' object to check types
            if (err instanceof errors.TokenExpiredError) {
                return res.status(401).json({ error: "Token expired", expiredAt: err.expiredAt });
            }

            if (err instanceof errors.JWTError) {
                return res.status(401).json({ error: "Unauthorized", message: err.message });
            }

            // Fallback for unexpected errors
            console.error(err);
            return res.status(500).json({ error: "Internal Server Error" });
        }
    }
}
