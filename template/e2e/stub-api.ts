import { createServer } from 'node:http';

// Stands in for the backend API during e2e runs. Erasable TypeScript only: Node runs this file directly.
// The health report has the shape of `StatusResource` in the Laravel and Symfony packs.
const healthReport = {
  data: { app: 'Stub API', environment: 'testing', database_reachable: true },
};

const server = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/api/health/status') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(healthReport));
    return;
  }
  response.writeHead(404, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ message: 'Not found' }));
});

server.listen(4010, '127.0.0.1');
