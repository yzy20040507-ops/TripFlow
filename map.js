'use strict';

window.createTripFlowMap = function createTripFlowMap({ onPick, onTileError }) {
  const L = window.L;
  const map = L.map('route-map', { zoomControl: true, minZoom: 10, maxZoom: 19, scrollWheelZoom: false });
  map.attributionControl.setPrefix(false);
  map.setView([31.2082, 121.4367], 15);
  const attribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution, maxZoom: 19 })
    .on('tileerror', onTileError).addTo(map);
  const routes = L.layerGroup().addTo(map);
  const markers = L.layerGroup().addTo(map);
  let picking;
  let liveMarkers = {};

  map.on('click', ({ latlng }) => { if (picking) onPick(picking, { lat: latlng.lat, lon: latlng.lng }); });

  function pick(key) {
    picking = key;
    map.getContainer().classList.toggle('is-picking', Boolean(key));
  }

  function marker(place, text, color, key) {
    const content = document.createElement('span');
    content.textContent = text;
    content.className = `map-dot ${color}`;
    const icon = L.divIcon({ className: 'trip-pin', html: content, iconSize: [31, 31], iconAnchor: [15, 15] });
    const tooltip = document.createElement('span');
    tooltip.textContent = place.name;
    const item = L.marker([place.lat, place.lon], { icon, title: place.name, alt: place.name });
    item.on('add', () => item.getElement()?.setAttribute('aria-label', place.name));
    item.bindTooltip(tooltip, { direction: 'top', offset: [0, -16] }).addTo(markers);
    liveMarkers[key] = item;
  }

  function setView(points, active, preview) {
    markers.clearLayers();
    routes.clearLayers();
    liveMarkers = {};
    const positions = [];
    const mainLine = active?.geometry || [];
    const draftLine = preview?.geometry || [];
    if (mainLine.length) {
      L.polyline(mainLine, { color: preview ? '#9a91b3' : '#7954ea', weight: preview ? 4 : 6, opacity: .94,
        dashArray: preview ? '7 8' : undefined, interactive: false }).addTo(routes);
      positions.push(...mainLine);
    }
    if (draftLine.length) {
      L.polyline(draftLine, { color: '#d85152', weight: 6, opacity: .96, interactive: false }).addTo(routes);
      positions.push(...draftLine);
    }
    if (points.origin) {
      marker(points.origin, '起', 'origin', 'origin');
      positions.push([points.origin.lat, points.origin.lon]);
    }
    if (points.destination) {
      marker(points.destination, '到', 'destination', 'destination');
      positions.push([points.destination.lat, points.destination.lon]);
    }
    const stop = (preview || active)?.stop || (!active ? points.via : null);
    if (stop) {
      marker(stop, '停', preview ? 'draft' : 'stop', 'stop');
      positions.push([stop.lat, stop.lon]);
    }
    if (positions.length === 1) map.setView(positions[0], 16);
    else if (positions.length > 1) map.fitBounds(positions, { padding: [33, 33], maxZoom: 17 });
  }

  return { setView, pick, refresh: () => map.invalidateSize({ pan: false }),
    focus: (key) => { const selected = liveMarkers[key]; if (selected) { map.panTo(selected.getLatLng()); selected.openTooltip(); } } };
};
