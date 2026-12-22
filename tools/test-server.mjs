import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import test from 'node:test';

const serverModule = new URL('../server.mjs', import.meta.url).href;
const bootstrap = `
import http from 'node:http';
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  this.once('listening', () => process.send({ address: this.address() }));
  return listen.apply(this, args);
};
await import(${JSON.stringify(serverModule)});
`;

function startServer(host) {
  const env = { ...process.env, PORT: '0' };
  if (host === undefined) delete env.HOST;
  else env.HOST = host;

  const child = spawn(process.execPath, ['--input-type=module', '-e', bootstrap], {
    env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server startup timed out\n${stderr}`)), 5000);
    child.once('message', (message) => {
      clearTimeout(timer);
      resolve(message.address);
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      reject(new Error(`server exited before listening (${code ?? signal})\n${stderr}`));
    });
  });

  return { child, ready, get stdout() { return stdout; }, get stderr() { return stderr; } };
}

async function stopServer(server) {
  if (server.child.exitCode !== null || server.child.signalCode !== null) return;
  server.child.kill();
  await new Promise((resolve) => server.child.once('exit', resolve));
}

function request(address, requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: address.port, path: requestPath }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.once('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.once('error', reject);
  });
}

let localServer;
let localAddress;
test.before(async () => {
  localServer = startServer();
  localAddress = await localServer.ready;
});
test.after(async () => stopServer(localServer));

test('binds to loopback by default and serves published and source JS assets', async () => {
  assert.equal(localAddress.address, '127.0.0.1');

  const home = await request(localAddress, '/');
  assert.equal(home.status, 200);
  assert.match(home.headers['content-type'], /^text\/html/);
  assert.equal(home.headers['x-content-type-options'], 'nosniff');
  assert.match(home.body, /特效实验室/);

  for (const [assetPath, contentType] of [
    ['/dist/app.js', /^text\/javascript/],
    ['/dist/lab.css', /^text\/css/],
    ['/effect-lab.html', /^text\/html/],
    ['/src/core/effect.js', /^text\/javascript/],
    ['/src/ui/exporter.js', /^text\/javascript/],
    ['/src/effects/misc/meteortrail.js', /^text\/javascript/],
  ]) {
    const asset = await request(localAddress, assetPath);
    assert.equal(asset.status, 200, `${assetPath} should be public`);
    assert.match(asset.headers['content-type'], contentType);
  }
});

test('rejects hidden, source, and traversal paths', async () => {
  for (const requestPath of [
    '/.git/config',
    '/.opencode/',
    '/docs/REVIEW.md',
    '/node_modules/esbuild/package.json',
    '/tools/build.mjs',
    '/src/ui/theme.css',
    '/src/',
    '/%2e%2e/package.json',
    '/dist/%2e%2e/tools/build.mjs',
    '/%2e%2e%2fpackage.json',
    '/src/../tools/build.mjs',
  ]) {
    const response = await request(localAddress, requestPath);
    assert.equal(response.status, 403, `${requestPath} should be denied`);
  }
});

test('returns 400 for a decoded NUL and stays alive', async () => {
  const badRequest = await request(localAddress, '/%00');
  assert.equal(badRequest.status, 400);
  assert.equal((await request(localAddress, '/')).status, 200);
  assert.equal(localServer.child.exitCode, null, localServer.stderr);
});

test('an explicit HOST still controls the bind address', async (t) => {
  const server = startServer('0.0.0.0');
  t.after(() => stopServer(server));
  const address = await server.ready;
  assert.equal(address.address, '0.0.0.0');
});
