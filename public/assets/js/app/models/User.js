import { HTTPClient } from "#raw-fetch";

const http = new HTTPClient();

export class User {
    constructor(data = {}) {
        this.id = data.id;
        this.name = data.name;
        this.email = data.email;
        this.avatar = data.avatar || '/default-avatar.png';
    }

    // Static method to find a user (API call)
    static async find(id) {
        const data = await http.get(`/api/users/${id}`);
        return new User(data);
    }

    // Instance method to check roles
    isAdmin() {
        return this.email.endsWith('@admin.com'); // Simplified logic
    }
}
