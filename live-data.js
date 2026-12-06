'use strict';

window.TripFlowData = (() => {
  const shanghai = { lat: 31.2096, lon: 121.4338 };
  const routing = 'https://routing.openstreetmap.de/routed-foot';
  const placeCache = new Map();
  const routeCache = new Map();
  let nextRouteCall = 0;

  function fail(message) { return new Error(message); }

  async function fetchJson(url, label, signal) {
    const timeout = AbortSignal.timeout(14000);
    try {
      const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (!response.ok) throw fail('HTTP ' + response.status);
      return await response.json();
    } catch {
      if (signal?.aborted) throw signal.reason;
      throw fail(`${label}暂时无响应，请稍后重试。`);
    }
  }

  function inShanghai({ lat, lon }) {
    return lat >= 30.66 && lat <= 31.88 && lon >= 120.87 && lon <= 122.18;
  }

  function distance(a, b) {
    const north = (a.lat - b.lat) * 111200;
    const east = (a.lon - b.lon) * 111200 * Math.cos((a.lat + b.lat) * Math.PI / 360);
    return Math.hypot(north, east);
  }

  function remember(cache, key, value) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(key, value);
    return value;
  }

  async function search(text, bias = shanghai, signal) {
    const key = `${text.trim()}|${bias.lat.toFixed(2)}|${bias.lon.toFixed(2)}`;
    if (placeCache.has(key)) return placeCache.get(key);
    const params = new URLSearchParams({ q: text, lat: bias.lat, lon: bias.lon, lang: 'default', limit: 6, bbox: '120.87,30.66,122.18,31.88' });
    const { features = [] } = await fetchJson(`https://photon.komoot.io/api/?${params}`, '地点搜索', signal);
    const matches = features.flatMap(({ geometry, properties }) => {
      if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates) || !properties) return [];
      const [lon, lat] = geometry.coordinates;
      const name = properties.name || properties.street || properties.district;
      if (!name || !Number.isFinite(lon) || !Number.isFinite(lat) || !inShanghai({ lat, lon })) return [];
      const address = [...new Set([properties.city, properties.district, properties.street].filter((field) => field && field !== name))].join(' · ');
      return [{ name, lat, lon, address }];
    });
    return remember(placeCache, key, matches);
  }

  function coordinates(points) {
    return points.map(({ lat, lon }) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
  }

  async function routeRequest(path, signal) {
    const now = Date.now();
    const scheduled = Math.max(now, nextRouteCall);
    nextRouteCall = scheduled + 1100;
    if (scheduled > now) await new Promise((resolve) => setTimeout(resolve, scheduled - now));
    if (signal?.aborted) throw signal.reason;
    return fetchJson(`${routing}/${path}`, '步行路径服务', signal);
  }

  async function walkingRoute(points, signal) {
    const key = coordinates(points);
    if (routeCache.has(key)) return routeCache.get(key);
    const data = await routeRequest(`route/v1/driving/${key}?overview=full&geometries=geojson&steps=false`, signal);
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route?.geometry?.coordinates?.length || !Number.isFinite(route.duration)) {
      throw fail('没找到可通行的步行路网。可以试着把站点换到附近的入口。');
    }
    if (data.waypoints?.some((point) => point.distance > 120)) throw fail('所选地点离已收录的步行道路较远，请改选该地点附近的入口。');
    const result = {
      duration: route.duration, metres: route.distance,
      legs: route.legs.map(({ duration, distance: metres }) => ({ duration, metres })),
      geometry: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
    };
    return remember(routeCache, key, result);
  }

  async function walkingMatrix(points, signal) {
    const { code, durations } = await routeRequest(`table/v1/driving/${coordinates(points)}?annotations=duration`, signal);
    if (code !== 'Ok' || !Array.isArray(durations)) throw fail('暂时无法计算这些地点的步行时间。');
    return durations;
  }

  const categories = {
    food: 'restaurant|fast_food', coffee: 'cafe', rest: 'cafe|library|community_centre', quiet: 'library|cafe', culture: 'library|arts_centre', shopping: '', scenic: '',
  };

  const searchWords = {
    food: ['餐厅', 'restaurant', 'amenity:restaurant'], coffee: ['咖啡', 'coffee', 'amenity:cafe'],
    rest: ['咖啡', 'coffee', 'amenity:cafe'], quiet: ['图书馆', 'library', 'amenity:library'],
    culture: ['博物馆', 'museum', 'tourism:museum'], shopping: ['商场', 'mall', 'shop:mall'], scenic: ['公园', 'park', 'leisure:park'],
  };

  async function findStops(origin, destination, interest, signal) {
    const span = distance(origin, destination);
    const fraction = span > 2200 ? 0.2 : 0.44;
    const lat = Math.round((origin.lat + (destination.lat - origin.lat) * fraction) * 10000) / 10000;
    const lon = Math.round((origin.lon + (destination.lon - origin.lon) * fraction) * 10000) / 10000;
    const point = `(around:850,${lat},${lon})`;
    const matching = categories[interest] ?? 'cafe|library|restaurant|community_centre';
    const clauses = [];
    if (matching) clauses.push(`nwr${point}["amenity"~"^(${matching})$"]["name"];`);
    if (['culture', 'scenic', undefined].includes(interest)) clauses.push(`nwr${point}["tourism"~"^(gallery|museum|attraction)$"]["name"];`);
    if (['scenic', undefined].includes(interest)) clauses.push(`nwr${point}["leisure"="park"]["name"];`);
    if (['shopping','culture'].includes(interest)) clauses.push(`nwr${point}["shop"~"^(books|gift|mall|department_store)$"]["name"];`);
    const query = `[out:json][timeout:12];(${clauses.join('')});out center 65;`;
    let elements = [];
    try {
      ({ elements = [] } = await fetchJson(`https://overpass.private.coffee/api/interpreter?${new URLSearchParams({ data: query })}`, '沿途地点服务', signal));
    } catch {
      if (signal?.aborted) throw signal.reason;
    }
    const stops = elements.flatMap(({ type, id, tags, center, lat: nodeLat, lon: nodeLon }) => {
      const lat = nodeLat ?? center?.lat;
      const lon = nodeLon ?? center?.lon;
      const name = tags?.['name:zh'] || tags?.name;
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const stop = { id: `${type}/${id}`, name, lat, lon, tags };
      if (distance(stop, origin) < 18 || distance(stop, destination) < 22) return [];
      return [stop];
    });
    if (!stops.length) {
      const [zh, en, filter] = searchWords[interest] || searchWords.coffee;
      const area = [lon - .013, lat - .010, lon + .013, lat + .010].join(',');
      for (const q of [zh, en]) {
        const params = new URLSearchParams({ q, lat, lon, lang: 'default', limit: 8, bbox: area, osm_tag: filter });
        const { features = [] } = await fetchJson(`https://photon.komoot.io/api/?${params}`, '沿途地点搜索', signal);
        for (const { geometry, properties } of features) {
          if (geometry?.type !== 'Point' || !properties?.name) continue;
          const [lon, lat] = geometry.coordinates;
          const entity = { N: 'node', W: 'way', R: 'relation' }[properties.osm_type];
          if (!entity || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          const stop = { id: `${entity}/${properties.osm_id}`, name: properties.name, lat, lon, tags: { [properties.osm_key]: properties.osm_value } };
          if (distance(stop, origin) >= 18 && distance(stop, destination) >= 22) stops.push(stop);
        }
        if (stops.length >= 4) break;
      }
    }
    const detour = (point) => distance(origin, point) + distance(point, destination);
    return [...new Map(stops.map((stop) => [stop.id, stop])).values()].sort((a, b) => detour(a) - detour(b));
  }

  function weatherKind(code) {
    if (code === 0) return ['晴', '☀'];
    if (code <= 3) return ['多云', '☁'];
    if (code < 50) return ['雾', '☁'];
    if ([71,73,75,77,85,86].includes(code)) return ['雪', '❄'];
    return [code >= 95 ? '雷阵雨' : '有雨', '☂'];
  }

  async function forecast(point, date, minute, signal) {
    const params = new URLSearchParams({ latitude: point.lat, longitude: point.lon, timezone: 'Asia/Shanghai', start_date: date, end_date: date,
      hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m' });
    const { hourly } = await fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`, '天气预报', signal);
    const hour = String(Math.floor(minute / 60)).padStart(2, '0');
    const index = hourly?.time?.indexOf(`${date}T${hour}:00`);
    const temperature = hourly?.temperature_2m?.[index];
    const code = hourly?.weather_code?.[index];
    if (!Number.isFinite(temperature) || !Number.isFinite(code)) throw fail('这个时段的天气数据未提供。');
    const rainChance = hourly.precipitation_probability?.[index];
    const [label, icon] = weatherKind(code);
    return { temperature, label, icon, time: `${hour}:00`, rainChance,
      scenario: icon === '☂' || rainChance >= 55 ? 'rain' : temperature >= 27 ? 'hot' : temperature <= 13 ? 'cold' : 'normal' };
  }

  return { inShanghai, search, walkingRoute, walkingMatrix, findStops, forecast, shanghai };
})();
