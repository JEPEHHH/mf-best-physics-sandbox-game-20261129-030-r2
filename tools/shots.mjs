// Screenshot pass: opens every staged scene in headless Chrome through a loopback-only
// static server (the game itself still loads nothing over the network), paints it at
// 1280x480 and writes a JPEG into screenshots/. Run: node tools/shots.mjs
// JPEG keeps every shot far under the 256 KiB cap; main.ts only bands other shapes.

import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, extname, resolve, sep, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = resolve(fileURLToPath(new URL('../game', import.meta.url)));
const outDir = resolve(fileURLToPath(new URL('../screenshots', import.meta.url)));
const sceneIds = ['01-dune-collapse', '02-lava-delta', '03-blast', '04-tower'];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const chromePath = process.env.CHROME ?? findChrome();
function findChrome() {
  const candidates = [
    `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ];
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  throw new Error('no chromium binary: set CHROME');
}

const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  const file = resolve(join(root, normalize(path === '/' ? '/index.html' : path)));
  if (!file.startsWith(root + sep) && file !== root) { response.writeHead(403).end(); return; }
  try {
    const body = readFileSync(file);
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((done) => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const chrome = spawn(chromePath, [
  '--headless=new', '--hide-scrollbars', '--no-sandbox', '--disable-gpu',
  '--force-device-scale-factor=1', '--window-size=1280,480',
  '--remote-debugging-port=0', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

const endpoint = await new Promise((done, fail) => {
  let buffer = '';
  chrome.stderr.on('data', (chunk) => {
    buffer += chunk;
    const match = buffer.match(/ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (match) done(`http://127.0.0.1:${match[1]}`);
  });
  setTimeout(() => fail(new Error('chrome did not open a debugging port')), 20000);
});

const listUrl = `${endpoint}/json/list`;
const targets = await (await fetch(listUrl)).json();
const target = targets.find((entry) => entry.type === 'page');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done) => socket.addEventListener('open', done));

let messageId = 0;
const waiting = new Map();
socket.addEventListener('message', (event) => {
  const data = JSON.parse(event.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data.result); waiting.delete(data.id); }
});
const send = (method, params = {}) => new Promise((done) => {
  const id = ++messageId;
  waiting.set(id, done);
  socket.send(JSON.stringify({ id, method, params }));
});

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false });
await send('Page.enable');
await send('Runtime.enable');

for (const sceneId of sceneIds) {
  const errors = [];
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?scene=${sceneId}` });
  await new Promise((done) => setTimeout(done, 900));
  const ready = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
  const faults = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__gameErrors || [])', returnByValue: true });
  errors.push(faults.result.value);
  if (!ready.result.value) throw new Error(`scene ${sceneId} not ready, errors ${faults.result.value}`);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85, captureBeyondViewport: false });
  writeFileSync(join(outDir, `${sceneId}.jpg`), Buffer.from(shot.data, 'base64'));
  const grains = await send('Runtime.evaluate', { expression: 'window.__stageGrains', returnByValue: true });
  console.log(`${sceneId}: ${grains.result.value} grains, ${Math.round(shot.data.length * 0.75)} bytes, errors ${faults.result.value}`);
}

socket.close();
chrome.kill();
server.close();
