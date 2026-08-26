const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;

// In-memory todo storage
let todos = [];
let nextId = 1;

// MIME types for static file serving
const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  const fullPath = path.join(__dirname, 'public', filePath);
  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': getMimeType(fullPath) });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const { method, url } = req;
  const parsedUrl = new URL(url, `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  // --- API Routes ---

  // GET /api/todos
  if (method === 'GET' && pathname === '/api/todos') {
    return sendJson(res, 200, todos);
  }

  // POST /api/todos
  if (method === 'POST' && pathname === '/api/todos') {
    try {
      const body = await parseBody(req);
      if (!body.title || typeof body.title !== 'string' || !body.title.trim()) {
        return sendJson(res, 400, { error: 'Title is required' });
      }
      const todo = {
        id: nextId++,
        title: body.title.trim(),
        completed: false,
        createdAt: new Date().toISOString(),
      };
      todos.push(todo);
      return sendJson(res, 201, todo);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // PUT /api/todos/:id
  if (method === 'PUT' && pathname.startsWith('/api/todos/')) {
    const id = parseInt(pathname.split('/').pop(), 10);
    const todo = todos.find((t) => t.id === id);
    if (!todo) {
      return sendJson(res, 404, { error: 'Todo not found' });
    }
    try {
      const body = await parseBody(req);
      if (body.title !== undefined) todo.title = String(body.title).trim();
      if (body.completed !== undefined) todo.completed = Boolean(body.completed);
      return sendJson(res, 200, todo);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // DELETE /api/todos/:id
  if (method === 'DELETE' && pathname.startsWith('/api/todos/')) {
    const id = parseInt(pathname.split('/').pop(), 10);
    const index = todos.findIndex((t) => t.id === id);
    if (index === -1) {
      return sendJson(res, 404, { error: 'Todo not found' });
    }
    const deleted = todos.splice(index, 1)[0];
    return sendJson(res, 200, deleted);
  }

  // --- Static File Serving ---
  let filePath = pathname === '/' ? '/index.html' : pathname;
  serveStaticFile(res, filePath);
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
