import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { contentType, parseRange, route, type Capture } from './routes';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Host without its port; a DNS-rebinding page arrives with its own host name. */
export function hostName(host: string | undefined): string {
  if (!host) return '';
  return host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
}

/**
 * Only this machine's own pages may talk to the service. Reads need a local
 * Host; changes also need a JSON body type (so a cross-site form cannot send
 * one without a CORS preflight, which is never answered) and, when the browser
 * sends one, a local Origin.
 */
export function allowed(req: Pick<IncomingMessage, 'method' | 'headers'>): boolean {
  if (!LOCAL_HOSTS.has(hostName(req.headers.host))) return false;
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.origin;
  if (origin && !LOCAL_HOSTS.has(hostName(origin.replace(/^https?:\/\//, '')))) return false;
  return (req.headers['content-type'] ?? '').startsWith('application/json');
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10_000) throw new Error('Body too large.');
  }
  if (!text) return {};
  const value = JSON.parse(text) as unknown;
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** Serves a file with Range support, so the video element can seek without loading the whole game. */
function sendFile(req: IncomingMessage, res: ServerResponse, file: string) {
  if (!existsSync(file)) return send(res, 404, { error: 'File not found.' });
  const size = statSync(file).size;
  const headers = { 'Content-Type': contentType(file), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const range = parseRange(req.headers.range, size);
  if (range === 'invalid') {
    res.writeHead(416, { 'Content-Range': `bytes */${size}` });
    return void res.end();
  }
  if (!range) {
    res.writeHead(200, { ...headers, 'Content-Length': size });
    return void createReadStream(file).pipe(res);
  }
  res.writeHead(206, { ...headers, 'Content-Length': range.end - range.start + 1, 'Content-Range': `bytes ${range.start}-${range.end}/${size}` });
  createReadStream(file, range).pipe(res);
}

/** The capture API over localhost HTTP, plus a server-sent event stream of snapshots, for the browser. */
export function createCaptureServer(capture: Capture): Server {
  const { service } = capture;
  return createServer(async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'Forbidden.' });
    const { pathname } = new URL(req.url ?? '/', 'http://local');

    if (req.method === 'GET' && pathname === '/api/capture/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      const push = () => res.write(`data: ${JSON.stringify({ state: service.state(), recordings: service.recordings() })}\n\n`);
      push();
      // Changes come in bursts (save, thumbnail, link); one message per burst is enough.
      let pending: NodeJS.Timeout | undefined;
      const onChange = () => { pending ??= setTimeout(() => { pending = undefined; push(); }, 150); };
      const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000);
      service.on('change', onChange);
      req.on('close', () => { service.off('change', onChange); clearInterval(keepAlive); clearTimeout(pending); });
      return;
    }

    const result = await route(capture, req.method ?? 'GET', pathname, () => readJson(req));
    if ('file' in result) sendFile(req, res, result.file);
    else send(res, result.status, result.json);
  });
}
