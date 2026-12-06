(function () {
  'use strict';

  const start = { name: '武康路街口', time: 880, point: [0.33, 0.70] };
  const booking = { name: '衡复摄影展', time: 990, buffer: 10, point: [0.79, 0.35] };
  const original = { name: '街区建筑漫步', time: 895, point: [0.47, 0.24] };
  const originalWalk = 24;

  const events = {
    rain: {
      name: '突然下雨',
      change: '户外漫步受降雨影响，优先换成室内停留。',
      accepts: (place) => place.indoor,
    },
    queue: {
      name: '排队太久',
      change: '原路线入口预计排队 45 分钟，改用现场等候不超过 10 分钟的备选。',
      accepts: (place) => place.wait <= 10,
    },
    tired: {
      name: '有点走累',
      change: '优先选有座位的地点，且全程步行不超过 20 分钟。',
      accepts: (place) => place.seats && place.legs[0] + place.legs[1] <= 20,
    },
  };

  const preferences = { walk: '少走一点', culture: '想看展逛书店', save: '尽量省钱' };
  const places = [
    { id: 'cafe', name: '梧桐咖啡馆', kind: '咖啡 · 室内有座', indoor: true, seats: true, cost: 36, open: 660, close: 1080, wait: 5, stay: 60, legs: [5, 9], culture: 1, point: [0.48, 0.55] },
    { id: 'book', name: '衡山街角书店', kind: '书店 · 有阅读座位', indoor: true, seats: true, cost: 0, open: 720, close: 1140, wait: 5, stay: 60, legs: [8, 11], culture: 3, point: [0.63, 0.68] },
    { id: 'gallery', name: '街坊小画廊', kind: '展览 · 室内', indoor: true, seats: false, cost: 28, open: 910, close: 1020, wait: 10, stay: 35, legs: [12, 13], culture: 4, point: [0.51, 0.41] },
    { id: 'garden', name: '梧桐口袋花园', kind: '街心花园 · 户外有座', indoor: false, seats: true, cost: 0, open: 540, close: 1080, wait: 0, stay: 55, legs: [10, 8], culture: 0, point: [0.33, 0.29] },
    { id: 'archive', name: '街区影像档案馆', kind: '摄影展 · 室内', indoor: true, seats: false, cost: 48, open: 955, close: 1080, wait: 15, stay: 35, legs: [13, 9], culture: 5, point: [0.66, 0.24] },
  ];

  function timeLabel(minutes) {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  function feasibleRoutes(event, preference) {
    if (!Object.hasOwn(events, event) || !Object.hasOwn(preferences, preference)) return [];

    const candidates = places.filter(events[event].accepts).map((place) => {
      const entry = Math.max(place.open, start.time + place.legs[0]) + place.wait;
      const leave = entry + place.stay;
      const arrival = leave + place.legs[1];
      return { ...place, entry, leave, arrival, walk: place.legs[0] + place.legs[1] };
    }).filter((route) => route.leave <= route.close && route.arrival <= booking.time - booking.buffer);

    const compare = {
      walk: (a, b) => a.walk - b.walk || a.cost - b.cost,
      culture: (a, b) => b.culture - a.culture || a.walk - b.walk,
      save: (a, b) => a.cost - b.cost || a.walk - b.walk,
    };
    return candidates.sort(compare[preference]);
  }

  function rankRoutes(routes, rankedIds) {
    if (!Array.isArray(rankedIds)) return routes;
    const knownIds = [...new Set(rankedIds)].filter((id) => routes.some((route) => route.id === id));
    return [...knownIds.map((id) => routes.find((route) => route.id === id)),
      ...routes.filter((route) => !knownIds.includes(route.id))];
  }

  const planner = { start, booking, original, originalWalk, events, preferences, timeLabel, feasibleRoutes, rankRoutes };
  if (typeof module !== 'undefined' && module.exports) module.exports = planner;
  else window.TripFlowPlanner = planner;
})();
