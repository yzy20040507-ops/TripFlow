'use strict';

window.TripFlowWardrobe = (() => {
  const categories = { top: '上装', bottom: '下装', shoes: '鞋履' };
  const seed = [
    { id: 'green', type: 'top', name: '墨绿针织衫', photo: './assets/wardrobe/sample_shoes_sneaker.png' },
    { id: 'khaki', type: 'bottom', name: '卡其长裤', photo: './assets/wardrobe/sample_bottom_pants.png' },
    { id: 'dark', type: 'bottom', name: '深色直筒裤', photo: './assets/wardrobe/sample_top_hoodie.png' },
    { id: 'walk', type: 'shoes', name: '运动鞋', photo: './assets/wardrobe/walking-shoes.jpg' },
  ];
  const key = 'tripflow-wardrobe-v1';
  let state = { items: [], choices: {}, packed: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved?.items) && Array.isArray(saved?.packed) && saved.choices && typeof saved.choices === 'object') state = saved;
  } catch { /* Browsers may block storage in a local file. */ }

  const dialog = document.querySelector('#wardrobe-dialog');
  const inventory = document.querySelector('#closet-inventory');
  const outfit = document.querySelector('#outfit-pieces');
  const packing = document.querySelector('#packing-list');
  const clothingForm = document.querySelector('#clothing-form');
  const modelButton = document.querySelector('#wardrobe-model');
  const modelResult = document.querySelector('#wardrobe-model-result');
  let context = {};
  let contextVersion = 0;
  let filter;
  let opener;

  function save(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      state = next;
      return true;
    } catch {
      return false;
    }
  }

  function make(tag, classes, label) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (label) node.textContent = label;
    return node;
  }

  function render() {
    const wet = context.scenario === 'rain';
    const hot = context.scenario === 'hot';
    const cold = context.scenario === 'cold';
    const walking = context.route?.walk;
    const forecast = context.forecast;
    const time = forecast ? `${context.trip.date} ${forecast.time}` : '';
    const details = forecast ? `${time} · ${forecast.temperature.toFixed(1)}°C · ${forecast.label}${Number.isFinite(forecast.rainChance) ? ` · 降水概率 ${forecast.rainChance}%` : ''} · Open-Meteo` : '';
    document.querySelector('#outfit-context').textContent = forecast ? `${details}${walking === undefined ? '' : ` · 步行 ${walking} 分钟`}`
      : context.loading ? '正在查询行程时段的天气预报…' : context.trip ? '当前无法取得所选时段的天气预报。' : '设置行程后，按出发时段查看天气。';
    document.querySelector('#outfit-badge').textContent = !forecast ? '自选穿搭' : wet ? '雨天备选' : hot ? '炎热天气' : cold ? '降温搭配' : '城市步行';
    document.querySelector('#outfit-reason').textContent = !forecast ? '可以从衣橱里挑选或换上自己的衣物。' : wet
      ? '深色长裤适合应对湿路和溅水，出门前检查鞋底抓地力。'
      : cold ? '现有搭配可加一件挡风外层，进展厅后方便脱下。'
      : hot ? '尽量减少外层，步行时注意补水，室外加上防晒。'
      : '结合预报与步行时长，准备舒适的鞋和便于活动的衣物。';
    const available = [...seed, ...state.items];
    const backup = { top: 'green', bottom: wet ? 'dark' : 'khaki', shoes: 'walk' };
    const thumbnail = document.querySelector('#outfit-thumbnail');
    thumbnail.replaceChildren();
    const focused = outfit.contains(document.activeElement) ? document.activeElement.dataset.type : null;
    outfit.replaceChildren(...Object.entries(categories).map(([type, label]) => {
      const id = state.choices[type] || backup[type];
      const item = available.find((candidate) => candidate.id === id && candidate.type === type) || seed.find((candidate) => candidate.id === backup[type]);
      const button = make('button', `clothing-card clothing-${type}`);
      button.type = 'button';
      button.dataset.type = type;
      button.setAttribute('aria-label', `替换${label}：${item.name}`);
      const image = make('img');
      image.src = item.photo;
      image.alt = '';
      imgStyling(image, item);
      if (type !== 'shoes') thumbnail.append(image.cloneNode());
      const bottom = make('span', 'clothing-meta');
      bottom.append(make('small', '', label), make('strong', '', item.name), make('span', 'swap-label', '换一件'));
      button.append(image, bottom);
      button.addEventListener('click', () => openCloset(type, button));
      return button;
    }));
    if (focused) outfit.querySelector(`[data-type="${focused}"]`)?.focus({ preventScroll: true });
    const checklist = [['water', '水和充电宝']];
    if (context.trip) checklist.unshift(['ticket', '到场凭证或预约信息']);
    if (forecast && !hot) checklist.push(['layer', '薄外层']);
    if (wet) checklist.splice(1, 0, ['umbrella', '折叠伞'], ['tissues', '纸巾或小毛巾']);
    if (hot) checklist.splice(1, 0, ['sun', '防晒用品']);
    if (cold) checklist.splice(1, 0, ['warm', '挡风外套']);
    function updateCount() {
      const count = checklist.filter(([id]) => state.packed.includes(id)).length;
      document.querySelector('#packing-count').textContent = `已准备 ${count} / ${checklist.length} 项`;
    }
    packing.replaceChildren(...checklist.map(([id, name]) => {
      const row = make('label', 'packing-item');
      const input = make('input');
      input.type = 'checkbox';
      input.checked = state.packed.includes(id);
      input.addEventListener('change', () => {
        const packed = input.checked ? [...state.packed, id] : state.packed.filter((item) => item !== id);
        if (!save({ ...state, packed })) state = { ...state, packed };
        updateCount();
      });
      row.append(input, make('span', '', name));
      return row;
    }));
    updateCount();
  }

  function imgStyling(img, item) {
    if (item.id === 'walk') img.classList.add('shoes-photo');
  }

  function renderInventory() {
    const categorySelect = document.querySelector('#clothing-type');
    if (filter) categorySelect.value = filter;
    const options = [...seed, ...state.items].filter((item) => !filter || item.type === filter);
    inventory.replaceChildren(...options.map((item) => {
      const button = make('button', 'closet-item');
      button.type = 'button';
      const image = make('img');
      image.src = item.photo;
      image.alt = '';
      button.append(image, make('span', '', item.name));
      button.addEventListener('click', () => {
        const next = { ...state, choices: { ...state.choices, [item.type]: item.id } };
        if (!save(next)) state = next;
        render();
        dialog.close();
      });
      return button;
    }));
    if (!filter || state.choices[filter]) {
      const resetChoice = make('button', 'inline-button', '恢复随行程推荐');
      resetChoice.type = 'button';
      resetChoice.addEventListener('click', () => {
        const choices = { ...state.choices };
        for (const type of Object.keys(choices)) if (!filter || type === filter) delete choices[type];
        const next = { ...state, choices };
        if (!save(next)) state = next;
        render();
        dialog.close();
      });
      inventory.append(resetChoice);
    }
  }

  function openCloset(type, node) {
    filter = type;
    opener = node;
    clothingForm.reset();
    document.querySelector('#clothing-message').textContent = '';
    renderInventory();
    dialog.showModal();
  }

  const addButton = document.querySelector('#add-clothing');
  addButton.addEventListener('click', () => openCloset(null, addButton));
  document.querySelector('#close-closet').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    const type = opener?.dataset.type;
    const control = type ? outfit.querySelector(`[data-type="${type}"]`) : opener;
    control?.focus({ preventScroll: true });
  });

  clothingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = document.querySelector('#clothing-photo').files[0];
    const name = document.querySelector('#clothing-name').value.trim();
    const type = document.querySelector('#clothing-type').value;
    const message = document.querySelector('#clothing-message');
    if (!name || !file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8_000_000) {
      message.textContent = '请输入名称，并选择一张 8 MB 以下的 JPEG、PNG 或 WebP。';
      return;
    }
    const submit = clothingForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const bitmap = await createImageBitmap(file);
      if (!dialog.open) { bitmap.close(); return; }
      const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
      const buffer = document.createElement('canvas');
      buffer.width = Math.max(1, Math.round(bitmap.width * scale));
      buffer.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = buffer.getContext('2d');
      ctx.fillStyle = '#f5f5ef';
      ctx.fillRect(0, 0, buffer.width, buffer.height);
      ctx.drawImage(bitmap, 0, 0, buffer.width, buffer.height);
      bitmap.close();
      const item = { id: crypto.randomUUID(), type, name, photo: buffer.toDataURL('image/jpeg', .85) };
      const next = { ...state, items: [...state.items, item], choices: { ...state.choices, [type]: item.id } };
      if (!save(next)) {
        message.textContent = '当前浏览器无法保存照片，请在允许本地存储的浏览器中打开。';
        return;
      }
      render();
      dialog.close();
    } catch {
      message.textContent = '照片读取失败，请换一张图片。';
    } finally {
      submit.disabled = false;
    }
  });

  if (window.TripFlowWardrobeEnabled) modelButton.hidden = false;
  modelButton.addEventListener('click', async () => {
    const version = contextVersion;
    modelResult.hidden = false;
    modelResult.textContent = '正在调用 AIWardrobe…';
    modelButton.disabled = true;
    const params = new URLSearchParams({ scenario: context.scenario || 'normal', stopName: context.route?.stop?.name || context.destination || '' });
    try {
      const response = await fetch(`./api/wardrobe-recommendation?${params}`, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error('Recommendation unavailable');
      const { text } = await response.json();
      if (version === contextVersion) modelResult.textContent = text;
    } catch {
      if (version === contextVersion) modelResult.textContent = '目前无法连接 AIWardrobe，仍可体验上方样衣与随身清单。';
    } finally {
      modelButton.disabled = false;
    }
  });

  return { update(next) {
    context = next;
    contextVersion++;
    modelResult.hidden = true;
    render();
  } };
})();
