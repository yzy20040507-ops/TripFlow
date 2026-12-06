'use strict';

const planner = window.TripFlowPlanner;
const { start, booking, original, originalWalk, events: scenarios, preferences, timeLabel } = planner;
const modelEnabled = window.TripFlowModelEnabled === true;
const form = document.querySelector('#replan-form');
const generate = document.querySelector('#generate');
const results = document.querySelector('#results');
const grid = document.querySelector('#result-grid');
const timeline = document.querySelector('#timeline');
const canvas = document.querySelector('#route-map');
const status = document.querySelector('#status');
const tripState = document.querySelector('#trip-state');
const compareMap = document.querySelector('#compare-map');
const inspector = document.querySelector('#map-inspector');
let activeRoute;
let previewRoute;
let activeEvent;
let selectedStop = 'now';
let showOriginal = true;
let pendingRequest = 0;

if (modelEnabled) {
  document.querySelector('#model-input').hidden = false;
  document.querySelector('#mode-label').textContent = '模型可用 · 示例数据';
  document.querySelector('#demo-note').textContent = '地点和时间为示例。输入的文字会发给已配置的模型服务。';
}

function element(tag, className, label) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (label !== undefined) item.textContent = label;
  return item;
}

const routeMap = window.createTripFlowMap({ canvas, pins: document.querySelector('#map-pins'), onChoose: selectStop });

function selectStop(id) {
  selectedStop = id;
  renderTrip();
}

function renderTrip() {
  const second = activeRoute ? {
    ...activeRoute, time: activeRoute.entry,
    detail: `${activeRoute.kind} · ${timeLabel(activeRoute.leave)} 离开`, tag: '已替换',
  } : { ...original, detail: '户外 · 步行游览', tag: activeEvent ? '待替换' : '' };
  const stops = [
    { ...start, id: 'now', marker: '1', detail: '调整从这里开始', tag: '当前位置' },
    { ...second, id: 'stop', marker: '2' },
    { ...booking, id: 'booking', marker: '3', detail: activeRoute ? `预计 ${timeLabel(activeRoute.arrival)} 到场` : '最晚 16:20 到场', tag: '已预约' },
  ];
  const focusedStop = timeline.contains(document.activeElement) ? document.activeElement.dataset.place : null;
  timeline.replaceChildren(...stops.map((stop) => {
    const affected = stop.tag === '待替换';
    const row = element('li', affected ? 'affected' : '');
    const button = element('button', 'timeline-stop');
    button.type = 'button';
    button.dataset.place = stop.id;
    button.setAttribute('aria-pressed', String(stop.id === selectedStop));
    button.addEventListener('click', () => selectStop(stop.id));
    const number = element('span', 'stop-number', stop.marker);
    number.setAttribute('aria-hidden', 'true');
    const label = element('span');
    label.append(element('strong', '', stop.name), element('small', '', stop.detail));
    button.append(number, element('time', '', timeLabel(stop.time)), label);
    if (stop.tag) button.append(element('span', 'tag', stop.tag));
    row.append(button);
    return row;
  }));
  if (focusedStop) timeline.querySelector(`[data-place="${focusedStop}"]`)?.focus({ preventScroll: true });
  tripState.textContent = activeRoute ? '已调整' : activeEvent ? '等待确认' : '原行程';
  const shown = previewRoute || activeRoute;
  const hasAlternative = Boolean(shown);
  const pins = [...stops];
  if (previewRoute) {
    pins.push({ ...previewRoute, id: 'preview', marker: '＋', detail: `备选 · ${previewRoute.walk} 分钟步行 · 预计 ${timeLabel(previewRoute.arrival)} 到场` });
  }
  const routes = [{ points: [start.point, (activeRoute || original).point, booking.point] }];
  if (previewRoute) {
    if (!showOriginal) routes.pop();
    routes.push({ points: [start.point, previewRoute.point, booking.point], ghost: true });
  } else if (activeRoute && showOriginal) {
    routes.unshift({ points: [start.point, original.point, booking.point], ghost: true });
  }
  compareMap.hidden = !hasAlternative;
  compareMap.textContent = `${showOriginal ? '隐藏' : '显示'}${previewRoute ? '当前' : '原'}路线`;
  compareMap.setAttribute('aria-pressed', String(showOriginal));
  document.querySelector('#alternative-legend').hidden = !previewRoute && !(activeRoute && showOriginal);
  document.querySelector('#alternative-legend').textContent = previewRoute ? '备选路线' : '原路线';
  routeMap.setView(pins, routes, selectedStop);
  const selected = pins.find((pin) => pin.id === selectedStop) || pins[0];
  inspector.replaceChildren(element('strong', '', selected.name), element('span', '', selected.detail));
}

function updateTripContext() {
  const rain = activeEvent === 'rain';
  const activeWeather = document.querySelector('#hero-weather');
  activeWeather.querySelector('span').textContent = rain ? '☂' : '☁';
  activeWeather.querySelector('strong').textContent = rain ? '16°C · 小雨' : '18°C · 多云';
  window.TripFlowWardrobe.update({ scenario: activeEvent, route: activeRoute });
}

function renderResults(routes, preference, modelStatus) {
  const cards = routes.slice(0, 2).map((route, index) => {
    const card = element('article', 'route-option');
    const gained = originalWalk - route.walk;
    const walkChange = gained === 0 ? '步行时间与原路线相同' : `比原路线${gained > 0 ? '少' : '多'}走 ${Math.abs(gained)} 分钟`;
    const margin = booking.time - route.arrival;
    const stats = element('dl', 'numbers');
    for (const [key, value] of [['总步行', `${route.walk} 分钟`], ['这站花费', `¥${route.cost}`], ['预计到场', timeLabel(route.arrival)]]) {
      const group = element('div');
      group.append(element('dt', '', key), element('dd', '', value));
      stats.append(group);
    }

    const selectedRoute = route.id === activeRoute?.id;
    const apply = element('button', 'button secondary', selectedRoute ? '已采用' : '采用这条路线');
    apply.type = 'button';
    apply.setAttribute('aria-label', `采用${route.name}方案`);
    apply.setAttribute('aria-pressed', String(selectedRoute));
    apply.addEventListener('click', () => {
      activeRoute = route;
      previewRoute = null;
      selectedStop = 'stop';
      showOriginal = true;
      for (const button of grid.querySelectorAll('.apply-route')) {
        const selected = button === apply;
        button.setAttribute('aria-pressed', String(selected));
        button.textContent = selected ? '已采用' : '采用这条路线';
      }
      for (const button of grid.querySelectorAll('.preview-route')) button.setAttribute('aria-pressed', 'false');
      renderTrip();
      updateTripContext();
      status.textContent = `已将建筑漫步换成${route.name}，预计 ${timeLabel(route.arrival)} 到达展览。`;
    });
    apply.classList.add('apply-route');

    const preview = element('button', 'button secondary preview-route', '在地图预览');
    preview.type = 'button';
    preview.setAttribute('aria-label', `在地图预览${route.name}`);
    preview.setAttribute('aria-pressed', String(route.id === previewRoute?.id));
    preview.addEventListener('click', () => {
      if (route.id === activeRoute?.id) {
        previewRoute = null;
        selectedStop = 'stop';
        for (const button of grid.querySelectorAll('.preview-route')) button.setAttribute('aria-pressed', 'false');
        renderTrip();
        return;
      }
      previewRoute = route;
      selectedStop = 'preview';
      showOriginal = true;
      for (const button of grid.querySelectorAll('.preview-route')) button.setAttribute('aria-pressed', String(button === preview));
      renderTrip();
      if (matchMedia('(max-width: 750px)').matches) canvas.scrollIntoView({ block: 'center' });
    });
    const actions = element('div', 'route-actions');
    actions.append(preview, apply);

    const priority = index === 0 ? '优先推荐' : '备选';
    card.append(element('h4', '', `${priority} · ${route.name}`),
      element('p', '', `${route.kind}。${walkChange}，提前 ${margin} 分钟到场。`), stats, actions);
    return card;
  });

  grid.replaceChildren(...cards);
  if (cards.length === 0) grid.append(element('p', '', '没有符合当前预约条件的备选。可保留原行程或直接去预约地点。'));
  document.querySelector('#results-context').textContent = scenarios[activeEvent].change;
  const method = modelStatus === 'model' ? '模型基于你的描述对可行方案排序。' : `按「${preferences[preference]}」进行规则排序。`;
  const prefix = modelStatus === 'fallback' ? '模型暂不可用，已切到规则演示。' : '';
  document.querySelector('#results-note').textContent = `${prefix}${method} 方案已校验开放时段、步行与 10 分钟入场缓冲。`;
  results.hidden = false;
  const heading = document.querySelector('#results-title');
  heading.focus({ preventScroll: true });
  results.scrollIntoView({ block: 'nearest' });
  status.textContent = `找到 ${cards.length} 条可行路线。`;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submission = ++pendingRequest;
  const data = new FormData(form);
  const scenario = data.get('event');
  const preference = data.get('preference');
  const wish = document.querySelector('#wish').value.trim();
  let routes = planner.feasibleRoutes(scenario, preference);
  let modelStatus = 'rules';
  if (modelEnabled && wish && routes.length > 1) {
    generate.disabled = true;
    generate.textContent = '正在理解你的偏好…';
    status.textContent = generate.textContent;
    try {
      const response = await fetch('./api/rank', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario, preference, wish }), signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Model unavailable');
      const result = await response.json();
      if (!Array.isArray(result.rankedIds) || !result.rankedIds.some((id) => routes.some((route) => route.id === id))) {
        throw new Error('Invalid model ranking');
      }
      routes = planner.rankRoutes(routes, result.rankedIds);
      modelStatus = 'model';
    } catch {
      modelStatus = 'fallback';
    } finally {
      generate.disabled = false;
      generate.textContent = '查看改线方案';
    }
  }
  if (submission !== pendingRequest) return;
  previewRoute = routes.slice(0, 2).find((route) => route.id !== activeRoute?.id);
  selectedStop = previewRoute ? 'preview' : 'stop';
  showOriginal = true;
  activeEvent = scenario;
  renderTrip();
  updateTripContext();
  renderResults(routes, preference, modelStatus);
});

document.querySelector('#reset').addEventListener('click', () => {
  pendingRequest++;
  activeRoute = null;
  previewRoute = null;
  activeEvent = null;
  selectedStop = 'now';
  results.hidden = true;
  form.reset();
  renderTrip();
  updateTripContext();
  status.textContent = '已恢复原行程。';
  generate.focus();
});

compareMap.addEventListener('click', () => {
  showOriginal = !showOriginal;
  renderTrip();
});
renderTrip();
updateTripContext();
