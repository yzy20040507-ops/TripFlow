'use strict';

window.createTripFlowMap = function createTripFlowMap({ canvas, pins, onChoose }) {
  const ctx = canvas.getContext('2d');
  const streets = window.TripFlowStreets;
  let selected = 'now';
  let activePins = [];
  let routes = [];
  let zoom = 1;
  let pan = [0, 0];
  let drag;

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);
    const point = ([x, y]) => [width * (0.5 + (x - 0.5) * zoom) + pan[0], height * (0.5 + (y - 0.5) * zoom) + pan[1]];

    function drawLine(points, color, thickness, dashed = false, fill = false) {
      ctx.beginPath();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash(dashed ? [7, 7] : []);
      points.forEach((entry, index) => {
        const [x, y] = point(entry);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (fill) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness;
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#171b33';
    ctx.fillRect(0, 0, width, height);
    for (const feature of streets) {
      const geometry = feature.path.map(([x, y]) => [x / 1000, y / 1000]);
      if (feature.kind === 'park') drawLine(geometry, '#2a2b49', 0, false, true);
      else drawLine(geometry, feature.kind === 'main' ? '#3c4262' : '#2b3150', feature.kind === 'main' ? 6 : 2.7);
    }
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = '#a2a7c5';
    ctx.fillText('衡复历史风貌区', ...point([.54, .16]));
    ctx.fillText('徐汇区', ...point([.16, .85]));

    for (const route of routes) {
      const [start, stop, end] = route.points;
      const shape = end ? [start, [start[0], stop[1] + .05], stop, [end[0] - .04, stop[1]], end] : [start, [.54,.61], [.72,.55], stop];
      const isAlternate = route.style === 'alternate';
      if (!isAlternate) drawLine(shape, route.style === 'preview' ? '#ff857a3c' : '#bcaeff35', 13);
      drawLine(shape, { alternate: '#868aaa', current: '#c4b4ff', preview: '#ff9286' }[route.style], isAlternate ? 3 : 4.5, isAlternate);
    }

    activePins.forEach((pin, index) => {
      const [x, y] = point(pin.point);
      const button = pins.children[index];
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
      button.hidden = x < 20 || y < 20 || x > width - 20 || y > height - 20;
    });
  }

  function setView(nextPins, nextRoutes, selection) {
    const focusedId = pins.contains(document.activeElement) ? document.activeElement.dataset.place : null;
    selected = selection;
    routes = nextRoutes;
    activePins = nextPins;
    if (pins.childElementCount !== nextPins.length || nextPins.some((pin, i) => pins.children[i].dataset.place !== pin.id)) {
      pins.replaceChildren(...nextPins.map((pin) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.place = pin.id;
        button.className = 'map-pin';
        button.addEventListener('click', () => onChoose(pin.id));
        return button;
      }));
    }
    nextPins.forEach((pin, index) => {
      const button = pins.children[index];
      button.textContent = pin.marker;
      button.setAttribute('aria-label', `地图站点 ${pin.name}`);
      button.setAttribute('aria-pressed', String(pin.id === selected));
      button.title = pin.name;
    });
    draw();
    if (focusedId && !pins.contains(document.activeElement)) pins.querySelector(`[data-place="${focusedId}"]`)?.focus({ preventScroll: true });
  }

  function changeZoom(amount) {
    zoom = Math.min(2.5, Math.max(0.85, zoom + amount));
    draw();
  }

  document.querySelector('#map-in').addEventListener('click', () => changeZoom(.25));
  document.querySelector('#map-out').addEventListener('click', () => changeZoom(-.25));
  document.querySelector('#map-home').addEventListener('click', () => {
    zoom = 1;
    pan = [0, 0];
    draw();
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    drag = [event.clientX - pan[0], event.clientY - pan[1]];
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const { width, height } = canvas.getBoundingClientRect();
    const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));
    pan = [clamp(event.clientX - drag[0], width * .52), clamp(event.clientY - drag[1], height * .52)];
    draw();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  new ResizeObserver(draw).observe(canvas);
  return { setView };
};
