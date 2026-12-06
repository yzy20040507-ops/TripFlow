'use strict';

const planner = window.TripFlowPlanner;
const model = window.TripFlowModel;
const { start, booking, original, originalWalk, timeLabel } = planner;
const select = (selector) => document.querySelector(selector);
const form = select('#replan-form');
const wish = select('#wish');
const generate = select('#generate');
const cancel = select('#cancel-generation');
const progress = select('#generation-progress');
const results = select('#results');
const grid = select('#result-grid');
const timeline = select('#timeline');
const canvas = select('#route-map');
const status = select('#status');
const compareMap = select('#compare-map');
const modelDialog = select('#model-dialog');
let activeRoute = null;
let previousRoute;
let previewRoute = null;
let lastIntent = {};
let selectedStop = 'now';
let showCurrent = true;
let request;
let applyFromMap;

function el(tag, className, label) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (label !== undefined) item.textContent = label;
  return item;
}

const routeMap = window.createTripFlowMap({ canvas, pins: select('#map-pins'), onChoose: selectStop });

function selectStop(id) {
  selectedStop = id;
  renderTrip();
}

function routePoints(route) {
  return route?.direct ? [start.point, booking.point] : [start.point, route?.point || original.point, booking.point];
}

function renderTrip() {
  const second = activeRoute ? {
    ...activeRoute, time: activeRoute.entry, detail: `${activeRoute.kind} · ${timeLabel(activeRoute.leave)} 离开`, tag: '已更新',
  } : { ...original, detail: '户外 · 步行游览', tag: '' };
  const stops = [{ ...start, time: activeRoute?.depart ?? start.time, id: 'now', marker: '1', detail: '从这里出发', tag: '当前位置' }];
  if (!activeRoute?.direct) stops.push({ ...second, id: 'stop', marker: '2' });
  stops.push({ ...booking, id: 'booking', marker: activeRoute?.direct ? '2' : '3',
    detail: activeRoute ? `预计 ${timeLabel(activeRoute.arrival)} 到场` : '最晚 16:20 到场', tag: '已锁定' });

  if (previewRoute?.direct && selectedStop === 'preview') selectedStop = 'booking';
  const pins = [...stops];
  if (previewRoute && !previewRoute.direct && previewRoute.id !== activeRoute?.id) {
    pins.push({ ...previewRoute, id: 'preview', marker: '＋', detail: `草案 · ${previewRoute.walk} 分钟步行 · ${timeLabel(previewRoute.arrival)} 到场` });
  }
  if (!pins.some(({ id }) => id === selectedStop)) selectedStop = previewRoute ? 'booking' : 'now';

  const focused = timeline.contains(document.activeElement) ? document.activeElement.dataset.place : null;
  timeline.replaceChildren(...stops.map((stop) => {
    const row = el('li');
    const button = el('button', 'timeline-stop');
    button.type = 'button';
    button.dataset.place = stop.id;
    button.setAttribute('aria-pressed', String(stop.id === selectedStop));
    button.addEventListener('click', () => selectStop(stop.id));
    const number = el('span', 'stop-number', stop.marker);
    number.setAttribute('aria-hidden', 'true');
    const details = el('span');
    details.append(el('strong', '', stop.name), el('small', '', stop.detail));
    button.append(number, el('time', '', timeLabel(stop.time)), details);
    if (stop.tag) button.append(el('span', 'tag', stop.tag));
    row.append(button);
    return row;
  }));
  if (focused) timeline.querySelector(`[data-place="${focused}"]`)?.focus({ preventScroll: true });
  select('#trip-state').textContent = previewRoute ? '预览草案' : activeRoute ? '已调整' : '原行程';

  const layers = [];
  if (previewRoute) {
    if (showCurrent) layers.push({ points: routePoints(activeRoute), style: 'alternate' });
    layers.push({ points: routePoints(previewRoute), style: 'preview' });
  } else {
    if (activeRoute && showCurrent) layers.push({ points: routePoints(null), style: 'alternate' });
    layers.push({ points: routePoints(activeRoute), style: 'current' });
  }
  compareMap.hidden = !activeRoute && !previewRoute;
  compareMap.textContent = `${showCurrent ? '隐藏' : '显示'}${previewRoute ? '当前' : '原'}路线`;
  compareMap.setAttribute('aria-pressed', String(showCurrent));
  const leadLegend = select('#current-legend');
  leadLegend.textContent = previewRoute ? '备选路线' : '当前路线';
  leadLegend.classList.toggle('preview', Boolean(previewRoute));
  const secondLegend = select('#alternative-legend');
  secondLegend.hidden = !(showCurrent && (activeRoute || previewRoute));
  secondLegend.textContent = previewRoute ? '当前路线' : '原路线';
  routeMap.setView(pins, layers, selectedStop);
  const selected = pins.find((pin) => pin.id === selectedStop);
  select('#map-inspector').replaceChildren(el('strong', '', selected.name), el('span', '', selected.detail));
  renderSchedule(previewRoute || activeRoute);
  select('#map-preview-actions').hidden = !previewRoute;
}

function renderSchedule(route) {
  const container = select('#schedule-strip');
  container.hidden = !route;
  if (!route) return;
  const total = booking.time - start.time;
  const percent = (minutes) => `${100 * (minutes - start.time) / total}%`;
  const headings = el('div', 'schedule-labels');
  headings.append(el('strong', '', `${timeLabel(route.depart)} 出发 · ${timeLabel(route.arrival)} 到场`),
    el('span', '', `提前 ${booking.time - route.arrival} 分钟`));
  const track = el('div', 'schedule-track');
  track.setAttribute('aria-hidden', 'true');
  const travel = el('span', previewRoute ? 'schedule-travel preview' : 'schedule-travel');
  travel.style.left = percent(route.depart);
  travel.style.right = `calc(100% - ${percent(route.arrival)})`;
  const reservationBuffer = el('span', 'schedule-buffer');
  reservationBuffer.style.left = percent(booking.time - booking.buffer);
  track.append(travel, reservationBuffer);
  const scale = el('div', 'schedule-labels schedule-time');
  scale.append(el('span', '', `${timeLabel(start.time)} 原定出发`), el('span', '', `${timeLabel(booking.time)} 预约 · 最后 ${booking.buffer} 分钟为入场缓冲`));
  container.replaceChildren(headings, track, scale);
}

function updateWardrobe() {
  const weatherInfo = { rain: ['☂','16°C · 小雨'], hot: ['☀','27°C · 炎热'], cold: ['❄','12°C · 降温'] };
  const [icon, info] = weatherInfo[lastIntent.weather] || ['☁','18°C · 多云'];
  select('#hero-weather span').textContent = icon;
  select('#hero-weather strong').textContent = info;
  window.TripFlowWardrobe.update({ scenario: lastIntent.weather || (lastIntent.seat ? 'tired' : null), route: activeRoute });
}

function scrollToMap() {
  if (matchMedia('(max-width: 850px)').matches) select('#trip-title').scrollIntoView({ block: 'start' });
}

function renderResults({ routes, message }, detail, sourceLabel) {
  const routeButtons = [];
  const previewButtons = [];
  const undo = el('button', 'inline-button', '撤销这次改线');
  undo.type = 'button';
  undo.hidden = previousRoute === undefined;
  const receipt = el('div', 'route-receipt');
  const receiptText = el('p');
  receipt.hidden = previousRoute === undefined;
  receipt.append(receiptText, undo);

  function syncCards() {
    for (const [button, route] of routeButtons) {
      const applied = route === activeRoute;
      button.textContent = applied ? '已采用' : '采用方案';
      button.disabled = applied;
    }
    for (const [button, route, card] of previewButtons) {
      button.setAttribute('aria-pressed', String(route === previewRoute));
      card.classList.toggle('is-preview', route === previewRoute);
    }
    receiptText.textContent = activeRoute ? `当前行程已更新 · ${timeLabel(activeRoute.arrival)} 预计到场` : '已恢复原行程';
    receipt.hidden = previousRoute === undefined;
    undo.hidden = previousRoute === undefined;
  }

  function applyRoute(route, control) {
    previousRoute = activeRoute;
    activeRoute = route;
    previewRoute = null;
    selectedStop = route.direct ? 'booking' : 'stop';
    showCurrent = true;
    syncCards();
    renderTrip();
    updateWardrobe();
    status.textContent = `已采用${route.name}。预约仍是 16:30。`;
    control.focus({ preventScroll: true });
  }
  applyFromMap = () => { if (previewRoute) applyRoute(previewRoute, select('#trip-title')); };

  undo.addEventListener('click', () => {
    activeRoute = previousRoute;
    previousRoute = undefined;
    previewRoute = null;
    selectedStop = activeRoute?.direct ? 'booking' : 'stop';
    syncCards();
    renderTrip();
    updateWardrobe();
    status.textContent = '撤销成功，已恢复上一次行程。';
    select('#results-title').focus({ preventScroll: true });
  });

  const cards = routes.slice(0, 3).map((route, index) => {
    const card = el('article', 'route-option');
    const delta = route.walk - originalWalk;
    const walkChange = delta === 0 ? '与原路线步行时间相同' : `比原路线${delta > 0 ? '多' : '少'}走 ${Math.abs(delta)} 分钟`;
    const stats = el('dl', 'numbers');
    for (const [key, value] of [['总步行', `${route.walk} 分钟`], ['这站花费', `¥${route.cost}`], ['预计到场', timeLabel(route.arrival)]]) {
      const group = el('div');
      group.append(el('dt', '', key), el('dd', '', value));
      stats.append(group);
    }
    const apply = el('button', 'button primary apply-route', '采用方案');
    apply.type = 'button';
    apply.setAttribute('aria-label', `采用${route.name}方案`);
    apply.addEventListener('click', () => applyRoute(route, undo));
    routeButtons.push([apply, route]);
    const preview = el('button', 'button secondary preview-route', '在地图预览');
    preview.type = 'button';
    preview.setAttribute('aria-label', `在地图预览${route.name}`);
    preview.addEventListener('click', () => {
      previewRoute = route === activeRoute ? null : route;
      selectedStop = route.direct ? 'booking' : previewRoute ? 'preview' : 'stop';
      showCurrent = true;
      syncCards();
      renderTrip();
      scrollToMap();
    });
    previewButtons.push([preview, route, card]);

    const heading = el('div', 'route-card-heading');
    heading.append(el('h4', '', route.name), el('span', 'route-rank', index === 0 ? '推荐' : `备选 ${index}`));
    const actions = el('div', 'route-actions');
    actions.append(preview, apply);
    card.append(heading, el('p', '', `${route.kind}。${walkChange}。`), stats, actions);
    return card;
  });

  select('#results-title').textContent = cards.length ? `${cards.length} 条可行方案` : '需要再调整一下';
  select('#results-context').textContent = detail.summary || '';
  const labels = planner.describe(detail);
  select('#constraints').replaceChildren(...labels.map((label) => el('li', '', label)));
  grid.replaceChildren(...(message ? [el('p', 'route-message', message)] : []), ...cards, receipt);
  syncCards();
  select('#results-note').textContent = `${sourceLabel}。地点、花费和路程使用有限的演示数据。`;
  results.hidden = false;
  select('#results-title').focus({ preventScroll: true });
  results.scrollIntoView({ block: 'nearest' });
  status.textContent = cards.length ? `找到 ${cards.length} 条可行方案。` : message;
}

const sources = { rules: '文字试用 · 本地规则', server: '已连接 · 服务端模型', browser: '已选择 · 本机通义千问', cloud: '已连接 · OpenRouter' };
function refreshModel() {
  const mode = model.source();
  select('#mode-label').textContent = sources[mode];
  select('#model-settings').textContent = mode === 'rules' ? '启用模型' : '模型设置';
  select('#model-dialog-status').textContent = sources[mode];
  select('#enable-browser-model').disabled = !navigator.gpu || !model.canAuthorize || mode === 'server' || mode === 'browser';
  select('#authorize-model').disabled = !model.canAuthorize || mode === 'server' || mode === 'cloud';
  select('#disconnect-model').hidden = !['browser','cloud'].includes(mode);
  select('#demo-note').textContent = {
    rules: '先用文字试用，或在模型设置中启用本机或云模型。',
    server: '输入会由已配置的模型服务处理。',
    browser: '首次生成需下载模型。输入在本机处理。',
    cloud: '点击生成后，输入会发送给 OpenRouter 的免费模型。',
  }[mode];
}

function setBusy(busy, text = '') {
  form.setAttribute('aria-busy', String(busy));
  generate.disabled = busy;
  cancel.hidden = !busy;
  select('#model-settings').disabled = busy;
  progress.textContent = text;
  progress.hidden = !text;
}

function updateCount() { select('#character-count').textContent = `${wish.value.length} / 300`; }

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (request) return;
  const text = wish.value.trim();
  if (!text) { wish.setCustomValidity('请描述旅途中发生的变化。'); wish.reportValidity(); return; }
  const mode = model.source();
  const controller = new AbortController();
  request = controller;
  let sourceLabel = '文字试用 · 规则解析';
  const parsed = planner.parseRequest(text);
  let intent = parsed;
  setBusy(true, '正在读取变化并检查预约…');
  const timeout = setTimeout(() => controller.abort('timeout'), mode === 'browser' ? 180000 : 26000);
  try {
    if (mode !== 'rules') {
      const fromModel = await model.understand(text, { mode, signal: controller.signal, progress: (percent) => {
        if (request === controller) setBusy(true, percent < 100 ? `本机模型准备中 · ${percent}%` : '本机模型正在理解你的输入…');
      } });
      intent = { ...parsed, ...fromModel };
      for (const key of ['budget','maxWalk','maxWait','startAt','delay','direct','clarification']) if (parsed[key] !== undefined) intent[key] = parsed[key];
      if (parsed.blocked) intent.blocked = [...new Set([...(intent.blocked || []), ...parsed.blocked])];
      sourceLabel = { server: '服务端模型已解析', browser: '本机通义千问已解析', cloud: 'OpenRouter 云模型已解析' }[mode];
    }
  } catch {
    if (controller.signal.reason === 'cancelled') return;
    sourceLabel = '模型暂不可用 · 已切到规则解析';
  } finally {
    clearTimeout(timeout);
    request = null;
    setBusy(false);
    refreshModel();
  }
  if (controller.signal.reason === 'cancelled') return;
  if (!planner.describe(intent).length && !intent.clarification) {
    intent = { ...intent, clarification: mode === 'rules' || intent === parsed ? '文字试用没有识别出可计算的变化。试着补充现在几点、最多走多久、预算多少，或启用模型后重试。' : '还缺一点信息。你希望缩短路线、改变停留地点，还是直接去预约？' };
  }
  const plan = planner.planRoutes(intent);
  lastIntent = intent;
  previousRoute = undefined;
  previewRoute = plan.routes[0] || null;
  selectedStop = previewRoute && !previewRoute.direct ? 'preview' : 'booking';
  showCurrent = true;
  renderTrip();
  updateWardrobe();
  renderResults(plan, intent, sourceLabel);
});

wish.addEventListener('input', () => { wish.setCustomValidity(''); updateCount(); });
wish.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); form.requestSubmit(); }
});
document.querySelectorAll('[data-example]').forEach((button) => button.addEventListener('click', () => {
  wish.value = button.dataset.example;
  wish.setCustomValidity('');
  updateCount();
  wish.focus();
}));
cancel.addEventListener('click', () => { request?.abort('cancelled'); wish.focus(); });
select('#reset').addEventListener('click', () => {
  request?.abort('cancelled');
  activeRoute = null;
  previousRoute = undefined;
  previewRoute = null;
  lastIntent = {};
  selectedStop = 'now';
  showCurrent = true;
  results.hidden = true;
  form.reset();
  updateCount();
  renderTrip();
  updateWardrobe();
  status.textContent = '已恢复原行程。';
  wish.focus();
});
compareMap.addEventListener('click', () => { showCurrent = !showCurrent; renderTrip(); });
select('#apply-map-route').addEventListener('click', () => applyFromMap?.());

select('#model-settings').addEventListener('click', () => {
  select('#model-message').textContent = '';
  refreshModel();
  modelDialog.showModal();
});
select('#close-model').addEventListener('click', () => modelDialog.close());
select('#enable-browser-model').addEventListener('click', () => {
  try { model.enableBrowser(); refreshModel(); modelDialog.close(); }
  catch { select('#model-message').textContent = '此浏览器暂不支持本机模型。可以使用 OpenRouter。'; }
});
select('#authorize-model').addEventListener('click', async () => {
  try { await model.authorize(wish.value); }
  catch { select('#model-message').textContent = '无法打开授权页，请在独立浏览器中重试。'; }
});
select('#disconnect-model').addEventListener('click', () => { model.disconnect(); refreshModel(); modelDialog.close(); });
model.completeAuth().then((result) => {
  if (!result) return;
  wish.value = result.draft;
  updateCount();
  refreshModel();
  setBusy(false, '已连接 OpenRouter，可以生成方案。');
  wish.focus();
}).catch(() => setBusy(false, 'OpenRouter 授权未完成，可以在模型设置中重试。'));

updateCount();
refreshModel();
renderTrip();
updateWardrobe();
