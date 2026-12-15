/**
 * Leaflet map for choosing a delivery pin. Tiles default to OpenStreetMap.
 * The OSMF tile usage policy does not allow unrestricted commercial traffic; set
 * VITE_MAP_TILE_URL to a self-hosted or approved tile endpoint before production volume.
 * The library is loaded only when the customer opens the map.
 */
const TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export async function mountLocationMap(container, { latitude, longitude, zoom = 5, onMoveEnd }) {
  const leaflet = await import('leaflet');
  await import('leaflet/dist/leaflet.css');
  const L = leaflet.default ?? leaflet;
  const map = L.map(container, {
    center: [latitude, longitude],
    zoom,
    zoomControl: false,
    attributionControl: true,
    zoomAnimation: false,
    fadeAnimation: false,
    markerZoomAnimation: false,
  });
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);

  // Opening the map, fitting it, or flying to a search result must not reverse-geocode.
  // Only a drag or an explicit zoom control reports the new centre.
  let reportMove = false;
  const handleMove = () => {
    if (!reportMove) return;
    const center = map.getCenter();
    onMoveEnd?.(center.lat, center.lng);
  };
  map.on('dragstart', () => {
    reportMove = true;
  });
  map.on('moveend', handleMove);
  const resize = () => map.invalidateSize();
  const fit = setTimeout(resize, 200);
  window.addEventListener('resize', resize);

  return {
    setView(lat, lng, nextZoom = 16) {
      reportMove = false;
      map.setView([lat, lng], nextZoom, { animate: false });
    },
    zoomIn() {
      reportMove = true;
      map.invalidateSize();
      map.zoomIn(1, { animate: false });
    },
    zoomOut() {
      reportMove = true;
      map.invalidateSize();
      map.zoomOut(1, { animate: false });
    },
    destroy() {
      clearTimeout(fit);
      window.removeEventListener('resize', resize);
      map.off('moveend', handleMove);
      map.remove();
    },
  };
}
