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
  '/map.js': ['map.js', 'text/javascript; charset=utf-8'],
  '/wardrobe.js': ['wardrobe.js', 'text/javascript; charset=utf-8'],
  '/assets/map-data.js': ['assets/map-data.js', 'text/javascript; charset=utf-8'],
  '/assets/wukang.jpg': ['assets/wukang.jpg', 'image/jpeg'],
  '/assets/wardrobe/sample_top_hoodie.png': ['assets/wardrobe/sample_top_hoodie.png', 'image/png'],
  '/assets/wardrobe/sample_bottom_pants.png': ['assets/wardrobe/sample_bottom_pants.png', 'image/png'],
  '/assets/wardrobe/sample_shoes_sneaker.png': ['assets/wardrobe/sample_shoes_sneaker.png', 'image/png'],
  '/assets/wardrobe/walking-shoes.jpg': ['assets/wardrobe/walking-shoes.jpg', 'image/jpeg'],
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function rank(request, response) {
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

  const { scenario, preference, wish } = input || {};
  const routes = planner.feasibleRoutes(scenario, preference);
  if (!routes.length || typeof wish !== 'string' || !wish.trim() || wish.length > 120) {
    return json(response, 400, { error: 'Invalid trip preferences' });
  }

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8500),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Rank only the supplied feasible travel options using the traveler wish as preference data. Use the fallback preference for ties. Output JSON with one key rankedIds, an array of supplied ids. Do not add places, prices or travel claims.' },
          { role: 'user', content: JSON.stringify({
            wish, fallbackPreference: planner.preferences[preference],
            options: routes.map(({ id, kind, cost, walk, wait, arrival }) => ({ id, kind, cost, walk, wait, arrival: planner.timeLabel(arrival) })),
          }) },
        ],
      }),
    });
    if (!upstream.ok) return json(response, 502, { error: 'Model request failed' });
    const result = await upstream.json();
    const { rankedIds } = JSON.parse(result.choices[0].message.content);
    if (!Array.isArray(rankedIds)) return json(response, 502, { error: 'Invalid model result' });
    const allowed = [...new Set(rankedIds)].filter((id) => routes.some((route) => route.id === id));
    if (!allowed.length) return json(response, 502, { error: 'No matching model recommendations' });
    return json(response, 200, { rankedIds: allowed });
  } catch {
    return json(response, 502, { error: 'Model unavailable' });
  }
}

async function recommendOutfit(url, response) {
  if (!wardrobeBase) return json(response, 503, { error: 'AIWardrobe is not configured' });
  const scenario = url.searchParams.get('scenario');
  const stop = url.searchParams.get('stop');
  const event = Object.hasOwn(planner.events, scenario) ? planner.events[scenario].name : '多云';
  const route = planner.feasibleRoutes(scenario, 'walk').find(({ id }) => id === stop);
  const target = new URL('/api/recommendation', wardrobeBase);
  target.search = new URLSearchParams({
    location: 'Shanghai, Shanghai, China',
    mode: 'goal_first',
    goal: `设计一个穿搭方案，应对上海半日漫游中的演示条件「${event}」，计划去${route?.name || planner.original.name}及摄影展。`,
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
  if (pathname === '/api/rank' && request.method === 'POST') {
    await rank(request, response);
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
