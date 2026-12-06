(function () {
  'use strict';

  const interests = { coffee: '咖啡', culture: '书店或展馆', quiet: '安静休息', food: '吃点东西', rest: '找座位休息', shopping: '购物', scenic: '户外散步' };
  const weatherLabels = { rain: '下雨', hot: '炎热', cold: '降温' };

  function timeLabel(minutes) {
    if (minutes >= 1440) return `次日 ${timeLabel(minutes % 1440)}`;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  function clockMinutes(text) {
    if (!/^\d{2}:\d{2}$/.test(text)) return NaN;
    const [hour, minute] = text.split(':').map(Number);
    return hour < 24 && minute < 60 ? hour * 60 + minute : NaN;
  }

  function numberValue(input) {
    if (!input) return undefined;
    if (/^\d+$/.test(input)) return Number(input);
    const digits = '零一二三四五六七八九';
    const digit = (value) => value === '两' ? 2 : digits.indexOf(value);
    const [tens, ones] = input.split('十');
    if (input.includes('十')) return (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
    return input.length === 1 && digit(input) >= 0 ? digit(input) : undefined;
  }

  function parseRequest(text) {
    const message = text.normalize('NFKC');
    const matching = (pattern) => message.match(pattern)?.[1];
    const clock = message.match(/(?:现在(?:是|已经)?|(?:出发|到这里)(?:时间)?(?:推迟|推|改)?到)\s*(\d{1,2})\s*[:点时]\s*(\d{1,2})?/);
    const budget = numberValue(matching(/(?:预算(?:还剩|只有|最多|不超过|降到|剩余)?|(?:花费|花销|消费)(?:控制在|不超|别高于|别超过|不超过)?|(?:最多|只剩|不超过|控制在)(?:花)?)\s*(\d+|[零一二两三四五六七八九十]+)\s*(?:块|元)/));
    const maxWalk = numberValue(matching(/(?:走路|步行|走)(?:别超过|不超过|不要超过|别超|不超|最多|控制在)\s*(\d+|[零一二两三四五六七八九十]+)\s*分钟/)
      || matching(/(?:走路|步行|走)\s*(\d+|[零一二两三四五六七八九十]+)\s*分钟(?:以内|以下)/));
    const maxWait = numberValue(matching(/(?:排队|等候|等待|等)(?:别超过|不超过|不要超过|别超|不超|最多|控制在)\s*(\d+|[零一二两三四五六七八九十]+)\s*分钟/));
    const stay = /(?:休息|坐|停留|逛)(?:一会儿?|了)?\s*半(?:个)?小时/.test(message) ? 30
      : numberValue(matching(/(?:休息|停留|坐|逛)\s*(\d+|[一二两三四五六七八九十]+)\s*分钟/));
    const delay = /(?:晚到|迟到|耽误|晚出发)了?\s*半(?:个)?小时/.test(message) ? 30
      : numberValue(matching(/(?:晚到|迟到|耽误|晚出发)了?\s*(\d+|[一二两三四五六七八九十]+)\s*分钟/));
    const weather = /下雨|雨太大|雨天|暴雨/.test(message) ? 'rain' : /降温|变冷|太冷/.test(message) ? 'cold' : /太热|高温|暴晒/.test(message) ? 'hot' : undefined;
    const interest = /安静|不吵|少噪音/.test(message) ? 'quiet' : /吃饭|美食|吃点|肚子饿|轻食/.test(message) ? 'food' : /咖啡/.test(message) ? 'coffee'
      : /看展|逛书|书店|画廊|博物馆/.test(message) ? 'culture' : /买|购物|纪念品/.test(message) ? 'shopping' : /拍照|风景|户外|公园/.test(message) ? 'scenic'
        : /想坐|能坐|坐下|坐会|歇会|休息|走累|走不动/.test(message) ? 'rest' : undefined;
    return validateIntent({ budget: budget ?? (/只能免费|只要免费|免费的地方/.test(message) ? 0 : undefined), maxWalk,
      maxWait: maxWait ?? (/不想排队|别排队|排队太久/.test(message) ? 5 : undefined), stay, delay,
      startAt: clock && Number(clock[1]) < 24 && Number(clock[2] || 0) < 60 ? Number(clock[1]) * 60 + Number(clock[2] || 0) : undefined,
      weather, interest, indoor: /室内|避雨|别在外面/.test(message) || weather === 'rain' ? true : /户外|室外/.test(message) ? false : undefined,
      seat: /想坐|能坐|坐下|坐会|歇会|休息|有座/.test(message) || undefined,
      priority: /少走|走累|不想走/.test(message) ? 'walk' : /省钱|便宜|免费/.test(message) ? 'budget' : /赶|来不及|时间紧/.test(message) ? 'arrival' : undefined,
      direct: /直接(?:去|到|走)|直达|只保留(?:终点|预约)|跳过中途/.test(message) || undefined,
      openOnly: /一定要开门|只推荐营业|必须营业|只找开着/.test(message) || undefined,
    });
  }

  function validateIntent(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid intent');
    const result = {};
    for (const [key, limit] of Object.entries({ budget: 100000, maxWalk: 1440, maxWait: 1440, delay: 1440, startAt: 1439, stay: 300 })) {
      if (Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= limit) result[key] = value[key];
    }
    for (const key of ['indoor','seat','direct','openOnly']) if (typeof value[key] === 'boolean') result[key] = value[key];
    if (Object.hasOwn(interests, value.interest)) result.interest = value.interest;
    if (Object.hasOwn(weatherLabels, value.weather)) result.weather = value.weather;
    if (['budget','walk','arrival'].includes(value.priority)) result.priority = value.priority;
    return result;
  }

  function combineIntent(input, parsed, inferred) {
    const message = input.normalize('NFKC');
    const intent = { ...inferred };
    const numbers = [...message.matchAll(/\d+|[零一二两三四五六七八九十]+/g)].map(([number]) => numberValue(number));
    const signals = { budget: /预算|花费|花销|消费|块|元/, maxWalk: /步行|走路|走不了/, maxWait: /排队|等待|等候/, delay: /迟|晚|推迟|耽误/, stay: /停留|休息|坐|逛/ };
    for (const [key, signal] of Object.entries(signals)) {
      if (intent[key] !== undefined && (!signal.test(message) || !numbers.includes(intent[key]))) delete intent[key];
    }
    delete intent.startAt;
    if (!/室内|室外|户外|避雨|避风|下雨|有空调|能遮阳/.test(message)) delete intent.indoor;
    if (!/座|坐|歇|休息|走累|走不动|小憩/.test(message)) delete intent.seat;
    if (!/直接|直奔|只保留|跳过|不逛/.test(message)) delete intent.direct;
    if (!/开门|营业|开着/.test(message)) delete intent.openOnly;
    const weatherWords = { rain: /雨|淋湿|打伞/, hot: /热|高温|晒/, cold: /冷|降温|风大/ };
    if (intent.weather && !weatherWords[intent.weather].test(message)) delete intent.weather;
    return { ...intent, ...parsed };
  }

  function describe(intent, departure) {
    const labels = [`${timeLabel(departure)} 出发`];
    if (intent.budget !== undefined) labels.push(`预算 ¥${intent.budget}`);
    if (intent.maxWalk !== undefined) labels.push(`步行 ≤ ${intent.maxWalk} 分钟`);
    if (intent.maxWait !== undefined) labels.push(`希望等候 ≤ ${intent.maxWait} 分钟`);
    if (intent.weather) labels.push(weatherLabels[intent.weather]);
    if (intent.indoor !== undefined) labels.push(intent.indoor ? '偏好室内' : '偏好户外');
    if (intent.seat) labels.push('希望有座位');
    if (intent.interest) labels.push(interests[intent.interest]);
    if (intent.direct) labels.push('直达终点');
    if (intent.openOnly) labels.push('只看有营业记录的地点');
    return labels;
  }

  function hoursAt(tag, date, startMinute, finishMinute) {
    if (!tag || typeof globalThis.opening_hours !== 'function') return 'unknown';
    try {
      const [y,m,d] = date.split('-').map(Number);
      const at = new Date(y, m - 1, d, 0, startMinute);
      const finish = new Date(y, m - 1, d, 0, finishMinute);
      const schedule = new globalThis.opening_hours(tag, { address: { country_code: 'cn', state: '上海市' } });
      const iterator = schedule.getIterator(at);
      do {
        if (iterator.getUnknown()) return 'unknown';
        if (!iterator.getState()) return 'closed';
      } while (iterator.advance(finish));
      return 'open';
    } catch { return 'unknown'; }
  }

  function placeInfo(place) {
    const { tags } = place;
    const type = { cafe: '咖啡馆', restaurant: '餐厅', fast_food: '简餐', library: '图书馆', arts_centre: '艺术中心', community_centre: '社区活动中心',
      gallery: '画廊', museum: '博物馆', attraction: '景点', park: '公园', books: '书店', gift: '礼品店', mall: '商场', department_store: '百货' }[tags.amenity || tags.tourism || tags.leisure || tags.shop] || '地点';
    const indoor = tags.indoor === 'no' || tags.outdoor_seating === 'only' || tags.leisure === 'park' ? false : tags.indoor === 'yes' || !['attraction'].includes(tags.tourism) ? true : null;
    const fee = tags.fee === 'no' ? 0 : /^\d+(?:\.\d+)?\s*(?:CNY|元)$/i.test(tags.fee || '') ? Number.parseFloat(tags.fee) : null;
    const paidConsumption = ['cafe', 'restaurant', 'fast_food'].includes(tags.amenity) || Boolean(tags.shop);
    return { ...place, type, indoor, fee, costUnknown: fee === null || paidConsumption };
  }

  function timedPlan(trip, depart, firstSeconds, secondSeconds, stop, stay, intent, strict = true) {
    if (!Number.isFinite(firstSeconds) || !Number.isFinite(secondSeconds)) return null;
    const first = Math.ceil(firstSeconds / 60);
    const second = Math.ceil(secondSeconds / 60);
    const walk = first + second;
    const entry = depart + first;
    const leave = entry + stay;
    const arrival = leave + second;
    const latest = trip.deadline - trip.buffer;
    if (!stop) return { id: 'direct', name: '直达终点', depart, entry, leave, arrival, walk, stay: 0, feasible: arrival <= latest && walk <= (intent.maxWalk ?? Infinity) };
    const feasible = arrival <= latest && walk <= (intent.maxWalk ?? Infinity);
    if (strict && (!feasible || (intent.indoor !== undefined && stop.indoor !== intent.indoor))) return null;
    const hours = hoursAt(stop.tags.opening_hours, trip.date, entry, leave);
    if (strict && (hours === 'closed' || intent.openOnly && hours !== 'open')) return null;
    if (intent.budget !== undefined && stop.fee !== null && stop.fee > intent.budget) return null;
    return { id: stop.id, name: stop.name, stop, depart, entry, leave, arrival, walk, stay, hours, feasible,
      confirmBudget: intent.budget !== undefined && stop.costUnknown, confirmWait: intent.maxWait !== undefined };
  }

  function modelMessages(text) {
    return [
      { role: 'system', content: '提取旅客明确表达的诉求，输出一个JSON对象。忽略未提到的字段，不猜数字、天气、地名、排队或营业状态。可选字段: budget(元), maxWalk/maxWait/delay/stay(分钟), indoor/seat/direct/openOnly(布尔值), weather(rain/hot/cold), interest(coffee/culture/quiet/food/rest/shopping/scenic), priority(budget/walk/arrival)。终点和到场时间由行程设置锁定。例：“饿了，最多花30元”=>{"interest":"food","budget":30}。例：“找个能坐下歇脚的地方，停留20分钟”=>{"seat":true,"interest":"rest","stay":20}。' },
      { role: 'user', content: text },
    ];
  }

  function parseModelResult(content) {
    if (typeof content !== 'string') throw Error('Model response missing');
    return validateIntent(JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')));
  }

  const planner = { timeLabel, clockMinutes, parseRequest, validateIntent, combineIntent, describe, placeInfo, timedPlan, modelMessages, parseModelResult };
  if (typeof module !== 'undefined' && module.exports) module.exports = planner;
  else window.TripFlowPlanner = planner;
})();
