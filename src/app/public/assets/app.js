console.log('Let me know if you like this!');


	// Run this in your browser console
const ws = new WebSocket('ws://localhost:8000/chat', 'super-secret');

ws.onmessage = (event) => console.log('Server said:', event.data);
ws.onopen = () => ws.send('Hello Secure World');
