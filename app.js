'use strict';

const planner = window.TripFlowPlanner;
const data = window.TripFlowData;
const model = window.TripFlowModel;
const { timeLabel } = planner;
const select = (selector) => document.querySelector(selector);
const keys = ['itinerary', 'replan', 'wardrobe', 'case'];
const titles = { origin: '出发地', destination: '终点', via: '停留点' };
const storageKey = 'tripflow-real-itinerary-v1';
const points = {};
let trip;
let active;
let previous;
let draft;
let waypoint;
let intent = {};
let options = [];
let weather;
let routeRequest;
let replanRequest;
let previewRequest;
let weatherRequest;

function el(tag, classes = '', text) {
  const node = document.createElement(tag);
  node.className = classes;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, classes, action) {
  const node = el('button', classes, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function note(selector, text) {
  const box = select(selector);
  box.textContent = text;
  box.hidden = !text;
}

function chinaNow() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const { year, month, day, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type,value]));
  return { date: `${year}-${month}-${day}`, minutes: Number(hour) * 60 + Number(minute) };
}

const map = window.createTripFlowMap({
  onPick(key, point) {
    if (!data.inShanghai(point)) { note('#map-pick-message', '请选择上海范围内的地点。'); return; }
    choosePoint(key, { ...point, name: `地图选点 ${point.lat.toFixed(4)}, ${point.lon.toFixed(4)}` });
    select(`#${key}-query`).focus({ preventScroll: true });
  },
  onTileError() { select('#route-footnote').classList.add('tile-error'); },
});

function showTab(name, navigate = true, focus = false) {
  if (!keys.includes(name)) name = location.hash === '#demo' ? 'replan' : 'itinerary';
  if (navigate && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
  for (const key of keys) {
    const selected = key === name;
    const tab = select(`#tab-${key}`);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    select(`#${key}`).hidden = !selected;
    if (focus && selected) tab.focus({ preventScroll: true });
  }
  select('#workspace').hidden = !['itinerary','replan'].includes(name);
  if (!select('#workspace').hidden) requestAnimationFrame(() => { map.refresh(); draw(); });
  if (navigate) window.scrollTo({ top: 0, behavior: 'instant' });
}

for (const key of keys) {
  const tab = select(`#tab-${key}`);
  tab.addEventListener('click', () => showTab(key));
  tab.addEventListener('keydown', (event) => {
    const current = keys.indexOf(key);
    const positions = { ArrowLeft: (current + keys.length - 1) % keys.length, ArrowRight: (current + 1) % keys.length, Home: 0, End: keys.length - 1 };
    if (positions[event.key] === undefined) return;
    event.preventDefault();
    showTab(keys[positions[event.key]], true, true);
  });
}
window.addEventListener('popstate', () => showTab(location.hash.slice(1), false));
window.addEventListener('hashchange', () => showTab(location.hash.slice(1), false));
document.querySelectorAll('[data-go-tab]').forEach((node) => node.addEventListener('click', () => showTab(node.dataset.goTab, true, true)));

function persist() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ points, date: select('#trip-date').value, depart: select('#trip-depart').value,
      deadline: select('#trip-deadline').value, buffer: select('#trip-buffer').value, stay: select('#via-stay').value, prepared: Boolean(trip) }));
  } catch { /* Location remains available for the current page. */ }
}

function clearPick() {
  waypoint = null;
  map.pick(null);
  note('#map-pick-message', '');
}

function invalidate() {
  routeRequest?.abort();
  replanRequest?.abort();
  previewRequest?.abort();
  weatherRequest?.abort();
  trip = active = previous = draft = weather = null;
  intent = {};
  options = [];
  select('#results').hidden = true;
  note('#trip-message', '');
  syncTrip();
  updateWardrobe();
  persist();
}

function choosePoint(key, place) {
  points[key] = place;
  select(`#${key}-query`).value = place.name;
  select(`#${key}-results`).replaceChildren(el('p', 'place-confirmed', place.address ? `已选择 · ${place.address}` : '已选择'));
  clearPick();
  invalidate();
  draw();
}

for (const key of Object.keys(titles)) {
  const row = select(`[data-location="${key}"]`);
  const field = select(`#${key}-query`);
  const list = select(`#${key}-results`);
  const search = row.querySelector('.search-place');
  let lookup;
  async function lookupPlace() {
    const text = field.value.trim();
    if (!text) { list.replaceChildren(el('p', 'feedback', `请输入${titles[key]}名称。`)); field.focus(); return; }
    lookup?.abort();
    const request = new AbortController();
    lookup = request;
    search.disabled = true;
    list.replaceChildren(el('p', 'feedback', '正在查找地点…'));
    try {
      const matches = await data.search(text, points.origin, request.signal);
      if (request.signal.aborted) return;
      if (!matches.length) { list.replaceChildren(el('p', 'feedback', '没有搜到这个上海地点。可换个关键词或在地图上选点。')); return; }
      list.replaceChildren(...matches.map((place) => {
        const choice = button('', 'place-option', () => { choosePoint(key, place); field.focus({ preventScroll: true }); });
        choice.append(el('strong', '', place.name), el('small', '', place.address));
        return choice;
      }));
    } catch (error) {
      if (!request.signal.aborted) list.replaceChildren(el('p', 'feedback', error.message));
    } finally { if (lookup === request) search.disabled = false; }
  }
  search.addEventListener('click', lookupPlace);
  field.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); lookupPlace(); } });
  field.addEventListener('input', () => {
    lookup?.abort(); search.disabled = false;
    if (points[key]) { delete points[key]; invalidate(); draw(); }
    list.replaceChildren();
  });
  row.querySelector('.map-pick').addEventListener('click', () => {
    if (waypoint === key) { clearPick(); return; }
    waypoint = key;
    map.pick(key);
    note('#map-pick-message', `请点击地图标记${titles[key]}。再次点击选点按钮可取消。`);
    if (matchMedia('(max-width:820px)').matches) select('#trip-title').scrollIntoView({ block: 'start' });
  });
}

select('#geolocate').addEventListener('click', () => {
  if (!navigator.geolocation) { note('#trip-message', '当前浏览器无法定位，请用地点搜索或地图选点。'); return; }
  const locate = select('#geolocate');
  locate.disabled = true;
  note('#trip-message', '正在请求定位权限…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    locate.disabled = false;
    const place = { name: '我的位置', lat: coords.latitude, lon: coords.longitude };
    if (!data.inShanghai(place)) { note('#trip-message', '当前位置在上海范围外，请用地点搜索或地图选点。'); return; }
    choosePoint('origin', place);
  }, () => { locate.disabled = false; note('#trip-message', '未获得定位，请用地点搜索或地图选点。'); }, { timeout: 10000 });
});

select('#add-via').addEventListener('click', () => {
  const fields = select('#via-fields');
  fields.hidden = !fields.hidden;
  select('#add-via').setAttribute('aria-expanded', String(!fields.hidden));
  select('#add-via').textContent = fields.hidden ? '＋ 添加中途停留' : '移除中途停留';
  if (fields.hidden) {
    delete points.via;
    select('#via-query').value = '';
    select('#via-results').replaceChildren();
    clearPick(); invalidate(); draw();
  }
});

function setDefaultTimes() {
  const now = chinaNow();
  select('#trip-date').value = now.date;
  select('#trip-date').min = now.date;
  select('#trip-depart').value = timeLabel(Math.min(now.minutes + 5, 1438));
  select('#trip-deadline').value = timeLabel(Math.min(now.minutes + 90, 1439));
}

select('#fill-real-route').addEventListener('click', () => {
  if (points.via) select('#add-via').click();
  choosePoint('origin', { name: '武康大楼', lat: 31.2062561, lon: 121.4337292, address: '武康路 · 徐汇区' });
  choosePoint('destination', { name: '上海图书馆（淮海中路）', lat: 31.2100122, lon: 121.4396546, address: '淮海中路 · 徐汇区' });
  setDefaultTimes(); persist();
});

for (const id of ['trip-date','trip-depart','trip-deadline','trip-buffer','via-stay']) {
  select(`#${id}`).addEventListener('input', () => { if (trip || routeRequest) { invalidate(); draw(); } else persist(); });
}

function routeWithGeometry(config, depart, geometry, stop, stay, conditions, strict) {
  const [first, second] = geometry.legs;
  const plan = planner.timedPlan(config, depart, first?.duration, second?.duration ?? 0, stop, stay, conditions, strict);
  return plan ? { ...plan, geometry: geometry.geometry, metres: geometry.metres } : null;
}

async function calculate() {
  const date = select('#trip-date').value;
  const depart = planner.clockMinutes(select('#trip-depart').value);
  const deadline = planner.clockMinutes(select('#trip-deadline').value);
  const buffer = Number(select('#trip-buffer').value);
  const stay = points.via ? Number(select('#via-stay').value) : 0;
  const now = chinaNow();
  if (!points.origin || !points.destination) { note('#trip-message', '请选择出发地和必须到达的地点。'); return; }
  if (!select('#via-fields').hidden && !points.via && select('#via-query').value.trim()) { note('#trip-message', '请选择一个中途地点，或移除中途停留。'); return; }
  if (!date || date < now.date || !Number.isFinite(depart) || !Number.isFinite(deadline) || deadline - buffer <= depart) {
    note('#trip-message', '请选择同一天的出发和到场时间，并为入场留出足够时间。'); return;
  }
  if (date === now.date && depart < now.minutes - 1) { note('#trip-message', '出发时间已过，请改成现在或稍后的时间。'); return; }
  invalidate();
  const request = new AbortController();
  routeRequest = request;
  const config = { ...points, date, depart, deadline, buffer, stay };
  const calculateButton = select('#calculate');
  calculateButton.disabled = true;
  note('#trip-message', '正在查询步行路网…');
  try {
    const through = config.via ? [config.origin, config.via, config.destination] : [config.origin, config.destination];
    const path = await data.walkingRoute(through, request.signal);
    if (request.signal.aborted) return;
    trip = config;
    active = routeWithGeometry(trip, depart, path, config.via ? planner.placeInfo({ ...config.via, id: 'via', tags: {} }) : null, stay, {}, false);
    note('#trip-message', active.feasible ? '' : `预计 ${timeLabel(active.arrival)} 到场，晚于 ${timeLabel(deadline - buffer)} 的最晚到场时间。可以尝试改线或调整出发时间。`);
    syncTrip(); draw(); refreshWeather(); persist();
  } catch (error) {
    if (!request.signal.aborted) note('#trip-message', error.message);
  } finally {
    if (routeRequest === request) { routeRequest = null; calculateButton.disabled = false; }
  }
}

select('#itinerary-form').addEventListener('submit', (event) => { event.preventDefault(); calculate(); });

function syncTrip() {
  select('#trip-receipt').hidden = !active;
  select('#replan-empty').hidden = Boolean(trip);
  select('#replan-form').hidden = !trip;
  select('#replan-summary').textContent = trip ? `${trip.destination.name} · ${timeLabel(trip.deadline)} 必须到场` : '先确定终点，改线时保留到场时间。';
  select('#refresh-weather').disabled = !trip;
  if (trip && active) select('#trip-receipt-text').textContent = `步行 ${active.walk} 分钟 · 预计 ${timeLabel(active.arrival)} 到达`;
}

function draw() {
  map.setView(points, active, draft);
  const shown = draft || active;
  select('#trip-state').textContent = draft ? '改线预览' : active ? '当前路线' : '上海';
  select('#map-caption').textContent = shown
    ? `${(shown.metres / 1000).toFixed(2)} 公里 · 步行 ${shown.walk} 分钟${shown.stay ? ` · 停留 ${shown.stay} 分钟` : ''}`
    : '选好地点后，可查看路线和预计到达时间。';
  select('#map-preview-actions').hidden = !draft;
  const timeline = select('#timeline');
  timeline.replaceChildren();
  renderSchedule(shown);
  if (!shown || !trip) return;
  const stops = [{ key: 'origin', place: trip.origin, time: shown.depart, detail: '出发' }];
  if (shown.stop) stops.push({ key: 'stop', place: shown.stop, time: shown.entry, detail: `停留 ${shown.stay} 分钟` });
  stops.push({ key: 'destination', place: trip.destination, time: shown.arrival, detail: `最晚 ${timeLabel(trip.deadline - trip.buffer)} 到场` });
  for (const [index, stop] of stops.entries()) {
    const li = el('li');
    const line = button('', 'timeline-stop', () => map.focus(stop.key));
    const detail = el('span');
    detail.append(el('strong', '', stop.place.name), el('small', '', stop.detail));
    line.append(el('span', 'stop-number', String(index + 1)), el('time', '', timeLabel(stop.time)), detail);
    li.append(line); timeline.append(li);
  }
}

function renderSchedule(route) {
  const strip = select('#schedule-strip');
  strip.hidden = !route || !trip;
  if (!route || !trip) return;
  const lastArrival = trip.deadline - trip.buffer;
  const slack = lastArrival - route.arrival;
  const labels = el('div', 'schedule-labels');
  labels.append(el('strong', '', `${timeLabel(route.depart)} 出发 · ${timeLabel(route.arrival)} 到场`),
    el('span', slack < 0 ? 'late' : '', slack < 0 ? `晚于最晚到场 ${-slack} 分钟` : `距最晚到场还有 ${slack} 分钟`));
  const width = Math.max(trip.deadline, route.arrival) - Math.min(trip.depart, route.depart);
  const percent = (minute) => `${100 * (minute - Math.min(trip.depart, route.depart)) / width}%`;
  const track = el('div', 'schedule-track');
  const travel = el('span', draft ? 'schedule-travel preview' : 'schedule-travel');
  travel.style.left = percent(route.depart);
  travel.style.right = `calc(100% - ${percent(route.arrival)})`;
  const buffer = el('span', 'schedule-buffer');
  buffer.style.left = percent(lastArrival);
  buffer.style.right = `calc(100% - ${percent(trip.deadline)})`;
  track.append(travel, buffer);
  const scale = el('span', 'schedule-time', `${timeLabel(trip.deadline)} 必须到场 · 预留 ${trip.buffer} 分钟`);
  strip.replaceChildren(labels, track, scale);
}

function updateWardrobe() {
  window.TripFlowWardrobe.update({ scenario: weather?.scenario, forecast: weather, route: active, trip,
    loading: Boolean(weatherRequest && !weather), destination: trip?.destination.name });
}

async function refreshWeather() {
  if (!trip) return;
  weatherRequest?.abort();
  const request = new AbortController();
  weatherRequest = request;
  weather = null;
  updateWardrobe();
  try {
    weather = await data.forecast(trip.origin, trip.date, active?.depart ?? trip.depart, request.signal);
  } catch { /* The wardrobe displays missing weather explicitly. */ }
  finally {
    if (weatherRequest === request) { weatherRequest = null; updateWardrobe(); }
  }
}
select('#refresh-weather').addEventListener('click', refreshWeather);

function setBusy(busy, text = '') {
  select('#generate').disabled = busy;
  select('#cancel-generation').hidden = !busy;
  select('#model-settings').disabled = busy;
  select('#replan-form').setAttribute('aria-busy', String(busy));
  note('#generation-progress', text);
}

function routeDetails(route) {
  if (!route.stop) return '沿步行路网直达，跳过中途停留。';
  const bits = [route.stop.type, `预计停留 ${route.stay} 分钟`, route.hours === 'open' ? '营业记录覆盖预计时段' : '营业时间待核实'];
  if (route.confirmBudget || route.stop.costUnknown) bits.push('费用待核实');
  else if (route.stop.fee === 0) bits.push('地图标注免入场费');
  else bits.push(`地图标注入场 ¥${route.stop.fee}`);
  if (route.confirmWait) bits.push('当日排队待核实');
  if (intent.seat) bits.push('座位情况待核实');
  return bits.join(' · ');
}

function renderOptions(message = '', source) {
  const grid = select('#result-grid');
  const cards = options.map((route) => {
    const card = el('article', `route-option${draft?.id === route.id ? ' is-preview' : ''}`);
    const head = el('div', 'route-card-heading');
    head.append(el('h3', '', route.name));
    if (route.stop) {
      const link = el('a', 'text-link route-source', '地图来源');
      link.href = `https://www.openstreetmap.org/${route.stop.id}`;
      link.target = '_blank'; link.rel = 'noopener';
      head.append(link);
    }
    const stats = el('dl', 'numbers');
    for (const [key,value] of [['步行', `${route.walk} 分钟`], ['预计到场', timeLabel(route.arrival)], ['距最晚到场', `${trip.deadline - trip.buffer - route.arrival} 分钟`]]) {
      const part = el('div'); part.append(el('dt', '', key), el('dd', '', value)); stats.append(part);
    }
    const preview = button('在地图预览', 'button secondary preview-route', () => previewOption(route, preview));
    const apply = button(active?.id === route.id && active.depart === route.depart ? '已在当前行程' : '采用', 'button primary apply-route', () => {
      if (draft?.id === route.id) useDraft();
      else previewOption(route, preview, true);
    });
    if (active?.id === route.id && active.depart === route.depart) apply.disabled = true;
    const actions = el('div', 'route-actions'); actions.append(preview, apply);
    card.append(head, el('p', '', routeDetails(route)), stats, actions);
    return card;
  });
  grid.replaceChildren(...(message ? [el('p', 'route-message', message)] : []), ...cards);
  if (source) select('#results-note').textContent = `${source} · 路线按步行路网估算，停留地点的排队没有实时数据。`;
  select('#undo-route').hidden = !previous;
  select('#results-title').textContent = cards.length ? `${cards.length} 条步行方案` : '暂时没有可行路线';
  select('#results').hidden = false;
}

async function previewOption(route, control, apply = false) {
  if (!trip) return;
  previewRequest?.abort();
  const request = new AbortController();
  previewRequest = request;
  control.disabled = true;
  note('#generation-progress', '正在复核完整步行路径…');
  try {
    if (route.geometry) draft = route;
    else {
      const geometry = await data.walkingRoute([trip.origin, route.stop, trip.destination], request.signal);
      if (request.signal.aborted) return;
      draft = routeWithGeometry(trip, route.depart, geometry, route.stop, route.stay, intent, true);
      if (!draft) throw Error('精确步行路线超出了时间限制，请选另一条。');
    }
    if (apply) useDraft();
    else {
      control.closest('.route-option').classList.add('is-preview');
      for (const card of document.querySelectorAll('.route-option')) if (card !== control.closest('.route-option')) card.classList.remove('is-preview');
      draw();
      if (matchMedia('(max-width:820px)').matches) select('#trip-title').scrollIntoView({ block: 'start' });
    }
    note('#generation-progress', '');
  } catch (error) {
    if (!request.signal.aborted) note('#generation-progress', error.message);
  } finally {
    if (previewRequest === request) previewRequest = null;
    control.disabled = false;
  }
}

function useDraft() {
  if (!draft?.feasible || !trip) return;
  previous = active; active = draft; draft = null;
  renderOptions(); syncTrip(); draw(); refreshWeather();
  select('#status').textContent = `已采用路线，预计 ${timeLabel(active.arrival)} 到达 ${trip.destination.name}。`;
  select('#trip-title').focus({ preventScroll: true });
}

select('#apply-map-route').addEventListener('click', useDraft);
select('#cancel-preview').addEventListener('click', () => { draft = null; draw(); renderOptions(); });
select('#undo-route').addEventListener('click', () => {
  if (!previous) return;
  active = previous; previous = null; draft = null;
  renderOptions(); syncTrip(); draw(); refreshWeather();
  select('#results-title').focus({ preventScroll: true });
});

select('#replan-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!trip || replanRequest) return;
  const text = select('#wish').value.trim();
  if (!text) { note('#generation-progress','请描述发生了什么变化。'); return; }
  previewRequest?.abort();
  draft = null;
  options = [];
  draw();
  select('#results').hidden = true;
  const request = new AbortController();
  replanRequest = request;
  const mode = model.source();
  setBusy(true, '正在读取变化…');
  let source = '自由文本 · 本地解析';
  let conditions = planner.parseRequest(text);
  try {
    if (mode !== 'rules') {
      const modelSignal = AbortSignal.any([request.signal, AbortSignal.timeout(mode === 'browser' ? 240000 : 26000)]);
      try {
        const value = await model.understand(text, { mode, signal: modelSignal, progress: (percent) => { if (replanRequest === request) setBusy(true, `正在启动本机模型 · ${percent}%`); } });
        conditions = planner.combineIntent(text, conditions, value);
        source = { server: '服务端模型', browser: '本机通义千问', cloud: 'OpenRouter 云模型' }[mode];
      } catch { source = '模型未返回 · 已用本地解析'; }
    }
    if (request.signal.aborted) return;
    if (!Object.keys(conditions).length) throw Error('还没有读出具体变化。可以补充现在几点、最多走多久或想在哪里停留。');
    intent = conditions;
    const now = chinaNow();
    const when = conditions.startAt ?? Math.max(trip.depart, active.depart) + (conditions.delay ?? 0);
    const depart = Math.max(when, now.date === trip.date ? now.minutes : 0);
    if (depart >= 1440) throw Error('调整后的出发已跨到第二天，请重设行程日期。');
    setBusy(true, '正在查询实际步行用时和沿途地点…');
    const geometry = await data.walkingRoute([trip.origin, trip.destination], request.signal);
    const direct = routeWithGeometry(trip, depart, geometry, null, 0, conditions, true);
    let message = '';
    if (!direct.feasible) {
      message = direct.arrival > trip.deadline - trip.buffer ? `步行直达也要 ${timeLabel(direct.arrival)} 到达，晚于最晚到场时间。` : `直达要步行 ${direct.walk} 分钟，已超过你的步行上限。`;
    } else if (!conditions.direct && (conditions.interest || conditions.indoor !== undefined || conditions.seat || conditions.stay || trip.via)) {
      try {
        const stops = (await data.findStops(trip.origin, trip.destination, conditions.interest, request.signal)).map(planner.placeInfo)
          .filter((stop) => conditions.indoor === undefined || stop.indoor === conditions.indoor).slice(0,8);
        if (stops.length) {
          const matrix = await data.walkingMatrix([trip.origin, ...stops, trip.destination], request.signal);
          const stay = conditions.stay ?? (trip.stay || 15);
          options = stops.flatMap((stop, index) => {
            const route = planner.timedPlan(trip, depart, matrix[0]?.[index + 1], matrix[index + 1]?.[stops.length + 1], stop, stay, conditions);
            return route ? [route] : [];
          });
          options.sort((a,b) => Number(a.confirmBudget) - Number(b.confirmBudget) || Number(b.hours === 'open') - Number(a.hours === 'open')
            || (conditions.priority === 'arrival' ? a.arrival - b.arrival : a.walk - b.walk));
          options = options.slice(0,3);
        }
        if (!options.length) message = '已查到真实步行路线。本次搜索没有找到可在到场前停留的地点。';
      } catch (error) {
        if (request.signal.aborted) return;
        message = error.message;
      }
    }
    if (direct.feasible) options.push(direct);
    select('#constraints').replaceChildren(...planner.describe(conditions, depart).map((label) => el('li', '', label)));
    renderOptions(message, source);
    select('#results-title').focus({ preventScroll: true });
  } catch (error) {
    if (!request.signal.aborted) { select('#constraints').replaceChildren(); renderOptions(error.message, source); }
  } finally {
    if (replanRequest === request) { replanRequest = null; setBusy(false); refreshModel(); }
  }
});

select('#cancel-generation').addEventListener('click', () => { replanRequest?.abort(); select('#wish').focus(); });
select('#wish').addEventListener('input', () => { select('#character-count').textContent = `${select('#wish').value.length} / 300`; });
select('#wish').addEventListener('keydown', (event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); select('#replan-form').requestSubmit(); } });

const modes = { rules: '本地解析', server: '服务端模型', browser: '本机通义千问', cloud: 'OpenRouter 云模型' };
const modelDialog = select('#model-dialog');
function refreshModel() {
  const mode = model.source();
  select('#mode-label').textContent = modes[mode];
  select('#model-settings').textContent = mode === 'rules' ? '启用模型' : '模型设置';
  select('#model-dialog-status').textContent = `当前：${modes[mode]}`;
  select('#enable-browser-model').disabled = !navigator.gpu || !model.canAuthorize || ['server','browser'].includes(mode);
  select('#authorize-model').disabled = !model.canAuthorize || ['server','cloud'].includes(mode);
  select('#disconnect-model').hidden = !['browser','cloud'].includes(mode);
  note('#demo-note', { rules: '本地解析支持常见表达。启用模型后可理解更多自由描述。',
    server: '输入由已配置的模型服务处理。', browser: '首次生成需下载模型。描述在本机处理。', cloud: '点击生成后，描述会发送给 OpenRouter。' }[mode]);
}
select('#model-settings').addEventListener('click', () => { note('#model-message', ''); refreshModel(); modelDialog.showModal(); });
select('#close-model').addEventListener('click', () => modelDialog.close());
select('#enable-browser-model').addEventListener('click', () => {
  try { model.enableBrowser(); refreshModel(); modelDialog.close(); }
  catch { note('#model-message', '此浏览器暂不支持本机模型，可以试用云模型。'); }
});
select('#authorize-model').addEventListener('click', async () => {
  try { persist(); await model.authorize(select('#wish').value); }
  catch { note('#model-message', '无法打开授权页，请在独立浏览器中重试。'); }
});
select('#disconnect-model').addEventListener('click', () => { model.disconnect(); refreshModel(); modelDialog.close(); });

setDefaultTimes();
let prepared = false;
try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey));
  if (saved?.date >= chinaNow().date) {
    if (saved.points?.via) select('#add-via').click();
    for (const key of Object.keys(titles)) {
      if (saved.points?.[key] && data.inShanghai(saved.points[key])) choosePoint(key, saved.points[key]);
    }
    for (const field of ['date','depart','deadline','buffer','stay']) if (saved[field]) select(`#${field === 'stay' ? 'via' : 'trip'}-${field}`).value = saved[field];
    prepared = saved.prepared;
  }
} catch { /* An unavailable session has no impact on trip planning. */ }
showTab(location.hash.slice(1), false);
refreshModel(); syncTrip(); draw(); updateWardrobe();
model.completeAuth().then(async (result) => {
  if (prepared) await calculate();
  if (!result) return;
  showTab('replan');
  select('#wish').value = result.draft;
  select('#wish').dispatchEvent(new Event('input'));
  refreshModel();
  select('#wish').focus();
}).catch(() => note('#generation-progress', 'OpenRouter 授权未完成，可重新启用。'));
