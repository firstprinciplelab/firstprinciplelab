const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');

const MIME_TYPES = require('./mime-types');
// Minimal implementation of NonHTMLStaticFileServer
class NonHTMLStaticFileServer {
  constructor(publicDir) {
    this.publicDir = path.resolve(publicDir);
    this.fileMap = new Map();
  }

  // Recursively build the file map.
  async initialize() {
    this.fileMap.clear();
    await this.scanDirectory(this.publicDir);
    console.log(`File map updated. Total files: ${this.fileMap.size}`);
  }

  async scanDirectory(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await this.scanDirectory(fullPath);
      } else if (entry.isFile()) {
        const relativePath = path.relative(this.publicDir, fullPath);
        const urlPath = '/' + relativePath.split(path.sep).join('/');
        this.fileMap.set(urlPath, fullPath);
      }
    }
  }

  // This is the serveFile method that will actually serve the file.
  // You can expand it with additional features (ETag, caching, compression, etc.)
  async serveFile(filePath, request, response, stat) {
    response.statusCode = 200;
    // Use the MIME_TYPES mapping to set the correct Content-Type.
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    response.setHeader('Content-Type', contentType);
    const stream = fsSync.createReadStream(filePath);
    stream.pipe(response);
    stream.on('error', (err) => {
      console.error('Stream error:', err);
      if (!response.headersSent) {
        response.statusCode = 500;
        response.end('Internal Server Error');
      }
    });
  }
  
  // async serveFile(filePath, request, response, stat) {
  //   // For simplicity, we serve the file as a binary stream.
  //   response.statusCode = 200;
  //   // Here you could also set Content-Type based on file extension.
  //   response.setHeader('Content-Type', 'application/octet-stream');
  //   const stream = fsSync.createReadStream(filePath);
  //   stream.pipe(response);
  //   stream.on('error', (err) => {
  //     console.error('Stream error:', err);
  //     if (!response.headersSent) {
  //       response.statusCode = 500;
  //       response.end('Internal Server Error');
  //     }
  //   });
  // }

  // Main serve method returns a boolean: true if the request was handled,
  // false if it should be passed on to the template engine.
  async serve(request, response) {
    let urlPath = request.url.split('?')[0];

    // If the requested resource is an HTML file, delegate to the template engine.
    if (path.extname(urlPath).toLowerCase() === '.html') {
      console.log(`HTML file request delegated: ${urlPath}`);
      return false; // Signal that this request is not handled.
    }

    // SECURITY: Resolve and normalize the requested path.
    const resolvedPath = path.resolve(this.publicDir, '.' + urlPath);
    if (!resolvedPath.startsWith(this.publicDir)) {
      response.statusCode = 403;
      response.end('Forbidden');
      console.warn(`Forbidden request: ${urlPath} resolved to ${resolvedPath}`);
      return true; // We handled it by rejecting the request.
    }

    // Try to serve from the in-memory file map first.
    if (this.fileMap.has(urlPath)) {
      const filePath = this.fileMap.get(urlPath);
      try {
        const stat = await fs.stat(filePath);
        await this.serveFile(filePath, request, response, stat);
        return true;
      } catch (err) {
        console.error('Error serving file from fileMap:', err);
        response.statusCode = 500;
        response.end('Internal Server Error');
        return true;
      }
    }

    try {
      const stat = await fs.stat(resolvedPath);
      if (stat.isDirectory()) {
        // For directories (which would normally serve HTML), delegate.
        console.log(`Directory request delegated: ${urlPath}`);
        return false;
      } else {
        await this.serveFile(resolvedPath, request, response, stat);
        return true;
      }
    } catch (err) {
      // Instead of sending a 404, delegate the request to your dynamic handler.
      console.error(`Static asset not found: ${urlPath}. Delegating to dynamic handler.`);
      return false;
    }
    

    // Fallback: check if the resolved path exists.
    // try {
    //   const stat = await fs.stat(resolvedPath);
    //   if (stat.isDirectory()) {
    //     // For directories (which would normally serve HTML), we delegate.
    //     console.log(`Directory request delegated: ${urlPath}`);
    //     return false;
    //   } else {
    //     await this.serveFile(resolvedPath, request, response, stat);
    //     return true;
    //   }
    // } catch (err) {
    //   response.statusCode = 404;
    //   response.end('404 Not Found');
    //   console.error(`404 Not Found: ${urlPath}`);
    //   return true;
    // }
  }
}

module.exports = NonHTMLStaticFileServer;


