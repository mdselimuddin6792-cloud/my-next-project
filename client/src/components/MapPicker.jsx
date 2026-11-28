import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** Muscat city centre — only used until the customer picks a point. */
const DEFAULT_CENTER = [23.588, 58.3829];
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const pinIcon = () =>
  L.divIcon({
    className: 'map-pin',
    html: '<span class="map-pin-dot"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

/**
 * OpenStreetMap picker used for the delivery location.
 *
 * `readOnly` renders the same map as a static preview (order tracking page).
 * No API key is needed: standard OSM raster tiles are used.
 *
 * Animations are disabled on purpose. The map lives inside cards that mount and
 * unmount with navigation, and an in-flight pan/zoom frame touching a detached
 * container throws inside Leaflet, so every move is applied instantly.
 */
export default function MapPicker({ value, onChange, height = 240, readOnly = false }) {
  const holderRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const latitude = value ? Number(value.latitude) : null;
  const longitude = value ? Number(value.longitude) : null;
  const hasValue = Number.isFinite(latitude) && Number.isFinite(longitude);

  const attachDrag = (marker) => {
    marker.on('dragend', () => {
      if (!mapRef.current) return;
      const position = marker.getLatLng();
      onChangeRef.current?.({
        latitude: Number(position.lat.toFixed(6)),
        longitude: Number(position.lng.toFixed(6)),
      });
    });
  };

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || mapRef.current) return undefined;

    const start = hasValue ? [latitude, longitude] : DEFAULT_CENTER;
    const map = L.map(holder, {
      center: start,
      zoom: hasValue ? 16 : 12,
      zoomControl: !readOnly,
      scrollWheelZoom: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      inertia: false,
    });
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    mapRef.current = map;

    if (hasValue) {
      markerRef.current = L.marker(start, { draggable: !readOnly, icon: pinIcon() }).addTo(map);
      if (!readOnly) attachDrag(markerRef.current);
    }

    if (!readOnly) {
      map.on('click', (event) => {
        const next = {
          latitude: Number(event.latlng.lat.toFixed(6)),
          longitude: Number(event.latlng.lng.toFixed(6)),
        };
        if (!markerRef.current) {
          markerRef.current = L.marker([next.latitude, next.longitude], {
            draggable: true,
            icon: pinIcon(),
          }).addTo(map);
          attachDrag(markerRef.current);
        } else {
          markerRef.current.setLatLng([next.latitude, next.longitude]);
        }
        onChangeRef.current?.(next);
      });
    }

    // The card can be laid out after Leaflet measures it; nudge the size once.
    const resize = window.setTimeout(() => {
      if (mapRef.current === map) map.invalidateSize({ animate: false });
    }, 80);

    return () => {
      window.clearTimeout(resize);
      try {
        map.stop();
        map.off();
        map.remove();
      } catch {
        /* the container was already detached; nothing left to clean up */
      }
      if (mapRef.current === map) mapRef.current = null;
      markerRef.current = null;
    };
    // The map is created once; later value changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasValue) return;
    const latlng = [latitude, longitude];
    if (!markerRef.current) {
      markerRef.current = L.marker(latlng, { draggable: !readOnly, icon: pinIcon() }).addTo(map);
      if (!readOnly) attachDrag(markerRef.current);
    } else {
      markerRef.current.setLatLng(latlng);
    }
    // Only recentre when the pin actually moved away from the middle.
    if (map.getCenter().distanceTo(latlng) > 1) {
      map.setView(latlng, Math.max(map.getZoom(), 15), { animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latitude, longitude, hasValue, readOnly]);

  return (
    <div className="map-shell" style={{ height }}>
      <div ref={holderRef} className="map-canvas" style={{ height }} />
      {!hasValue && !readOnly ? <div className="map-hint">Tap the map to drop a pin</div> : null}
    </div>
  );
}
