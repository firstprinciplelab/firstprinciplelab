// app/Http/Live/UserProfile.js
export class UserProfile extends LiveComponent {
    static dependencies = ['view', 'live.state', 'ObjectId'];// [cite: 1085]

    async updated(property, value) {
        if (property === 'username') {
            // High-performance non-blocking update via rawmongo
            await this.db.collection('users').updateOne(
                { _id: new this.ObjectId(this.state.userId) },
                { $set: { username: value } }
            ); //[cite: 35, 36]
        }
    }
}