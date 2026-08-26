import { ObjectId } from '#src/rawmongo/index.js'; 

export class MongoUserProvider {
    constructor(hasher, model) {
        this.hasher = hasher;
        this.model = model; 
    }

    async retrieveById(identifier) {
        console.log(`[MongoUserProvider] 🔎 Looking up ID: "${identifier}" (Type: ${typeof identifier})`);
        
        try {
            const oid = new ObjectId(identifier);
            console.log(`[MongoUserProvider] 🔄 Converted to ObjectId: ${oid}`);
            
            const user = await this.model.findOne({ _id: oid });
            console.log(`[MongoUserProvider] ${user ? '✅ Found User' : '❌ User Not Found'}`);
            
            return user;
        } catch (e) {
            console.error('[MongoUserProvider] 💥 ID Conversion Error:', e.message);
            return null;
        }
    }

    async retrieveByCredentials(credentials) {
        const query = { ...credentials };
        delete query.password;
        return await this.model.findOne(query);
    }

    async validateCredentials(user, credentials) {
        if (!user || !user.password) return false;
        return await this.hasher.check(credentials.password, user.password);
    }
}
