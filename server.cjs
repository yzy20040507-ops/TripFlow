'use strict';

const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const planner = require('./planner.js');

const port = Number(process.env.TRIPFLOW_PORT || 4173);
const apiKey = process.env.TRIPFLOW_API_KEY;
const model = process.env.TRIPFLOW_MODEL;
const endpoint = new URL('chat/completions', (process.env.TRIPFLOW_API_BASE || 'https://api.openai.com/v1/').replace(/\/?$/, '/'));
const modelEnabled = Boolean(apiKey && model);
const wardrobeBase = process.env.TRIPFLOW_WARDROBE_URL ? new URL(process.env.TRIPFLOW_WARDROBE_URL) : null;
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/planner.js': ['planner.js', 'text/javascript; charset=utf-8'],
  '/model.js': ['model.js', 'text/javascript; charset=utf-8'],
  '/model-worker.mjs': ['model-worker.mjs', 'text/javascript; charset=utf-8'],
  '/web-llm.mjs': ['node_modules/@mlc-ai/web-llm/lib/index.js', 'text/javascript; charset=utf-8'],
  '/live-data.js': ['live-data.js', 'text/javascript; charset=utf-8'],
  '/vendor/leaflet.js': ['node_modules/leaflet/dist/leaflet.js', 'text/javascript; charset=utf-8'],
  '/vendor/leaflet.css': ['node_modules/leaflet/dist/leaflet.css', 'text/css; charset=utf-8'],
  '/vendor/suncalc.js': ['node_modules/suncalc/suncalc.cjs', 'text/javascript; charset=utf-8'],
  '/vendor/opening-hours.js': ['node_modules/opening_hours/build/opening_hours.js', 'text/javascript; charset=utf-8'],
  '/map.js': ['map.js', 'text/javascript; charset=utf-8'],
  '/wardrobe.js': ['wardrobe.js', 'text/javascript; charset=utf-8'],
  '/assets/wardrobe/sample_top_hoodie.png': ['assets/wardrobe/sample_top_hoodie.png', 'image/png'],
  '/assets/wardrobe/sample_bottom_pants.png': ['assets/wardrobe/sample_bottom_pants.png', 'image/png'],
  '/assets/wardrobe/sample_shoes_sneaker.png': ['assets/wardrobe/sample_shoes_sneaker.png', 'image/png'],
  '/assets/wardrobe/walking-shoes.jpg': ['assets/wardrobe/walking-shoes.jpg', 'image/jpeg'],
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function interpret(request, response) {
  if (!modelEnabled) return json(response, 503, { error: 'Model is not configured' });
  if (!request.headers['content-type']?.startsWith('application/json')) {
    return json(response, 415, { error: 'Send JSON' });
  }

  let input;
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > 2048) {
        json(response, 413, { error: 'Input is too large' });
        return;
      }
      chunks.push(chunk);
    }
    input = JSON.parse(Buffer.concat(chunks));
  } catch {
    return json(response, 400, { error: 'Invalid JSON' });
  }

  const { text } = input || {};
  if (typeof text !== 'string' || !text.trim() || text.length > 300) {
    return json(response, 400, { error: 'Invalid trip preferences' });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: planner.modelMessages(text),
      }),
    });
    if (!upstream.ok) return json(response, 502, { error: 'Model request failed' });
    const result = await upstream.json();
    return json(response, 200, { intent: planner.parseModelResult(result.choices[0]?.message.content) });
  } catch {
    return json(response, 502, { error: 'Model unavailable' });
  }
}

async function recommendOutfit(url, response) {
  if (!wardrobeBase) return json(response, 503, { error: 'AIWardrobe is not configured' });
  const scenario = url.searchParams.get('scenario');
  const stopName = (url.searchParams.get('stopName') || '步行行程终点').slice(0,100);
  const events = { rain: '下雨', hot: '炎热', cold: '降温', tired: '步行疲劳' };
  const event = Object.hasOwn(events, scenario) ? events[scenario] : '多云';
  const target = new URL('/api/recommendation', wardrobeBase);
  target.search = new URLSearchParams({
    location: 'Shanghai, Shanghai, China',
    mode: 'goal_first',
    goal: `为步行去${stopName}准备合适的穿搭。关注${event}情况下的步行需求。`,
  });
  try {
    const upstream = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(23000) });
    if (!upstream.ok) throw new Error('Upstream wardrobe unavailable');
    const data = await upstream.json();
    const text = data.outfit_summary || data.recommendation_text;
    if (typeof text !== 'string' || !text.trim()) throw new Error('No outfit recommendation returned');
    return json(response, 200, { text: text.trim().slice(0, 700) });
  } catch {
    return json(response, 502, { error: 'AIWardrobe unavailable' });
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const { pathname } = url;
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (pathname === '/api/plan' && request.method === 'POST') {
    await interpret(request, response);
    return;
  }
  if (pathname === '/api/wardrobe-recommendation' && request.method === 'GET') {
    await recommendOutfit(url, response);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    json(response, 405, { error: 'Method not allowed' });
    return;
  }
  if (pathname === '/runtime.js') {
    response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(`window.TripFlowModelEnabled = ${modelEnabled};\nwindow.TripFlowWardrobeEnabled = ${Boolean(wardrobeBase)};`);
    return;
  }
  if (!Object.hasOwn(files, pathname)) {
    json(response, 404, { error: 'Not found' });
    return;
  }
  try {
    const [file, mime] = files[pathname];
    const data = await readFile(path.join(__dirname, file));
    response.writeHead(200, { 'Content-Type': mime });
    response.end(data);
  } catch {
    json(response, 500, { error: 'Could not load page' });
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`TripFlow http://127.0.0.1:${port}/ (${modelEnabled ? 'model enabled' : 'rules demo'})`);
});
