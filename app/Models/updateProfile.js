// app/Models/User.js (Example usage)
async function updateProfile(userId, data) {
    const user = await User.find(userId);
    // ... update logic
    
    // Dispatch global event [cite: 1201]
    // The RedisEventBridge will automatically broadcast this across nodes 
    app.resolve('events').dispatch('model:user:updated', { userId, data }); 
}