import L from 'leaflet';
import { useEffect, useRef } from 'react';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  kind: 'home' | 'sighting' | 'approx';
  indexNumber?: number;
  accuracyMeters?: number;
}

interface HuellitasMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  mode: 'public' | 'private' | 'picker';
  markers: MapMarkerItem[];
  onPickLocation?: (coords: { lat: number; lng: number }) => void;
  onSelectMarker?: (id: string) => void;
  selectedId?: string | null;
  heightClass?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createPinIcon(kind: 'home' | 'sighting', label?: string, selected = false): L.DivIcon {
  const isHome = kind === 'home';
  const bg = isHome ? '#173F35' : selected ? '#9A3412' : '#B45309';
  const ring = selected ? 'box-shadow: 0 0 0 5px rgba(180,83,9,0.28); transform: scale(1.12);' : 'box-shadow: 0 4px 12px rgba(23,63,53,0.28);';
  const inner = isHome
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="#FAF8F4"><path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3l9-8z"/></svg>'
    : `<span style="color:#FAF8F4;font-weight:700;font-size:12px;font-family:'IBM Plex Mono',monospace;">${escapeHtml(label || '•')}</span>`;

  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div style="width:34px;height:34px;border-radius:9999px;background:${bg};border:2.5px solid #FAF8F4;display:flex;align-items:center;justify-content:center;transition:transform 0.2s ease;${ring}">${inner}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

export function HuellitasMap({
  center,
  zoom = 14,
  mode,
  markers,
  onPickLocation,
  onSelectMarker,
  selectedId,
  heightClass = 'h-72',
}: HuellitasMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (mode === 'picker') {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickRef.current?.({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      });
    }

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 220);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // Initialize map once; updates happen in the next effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const boundsPoints: L.LatLngExpression[] = [];
    const sightingPath: L.LatLngExpression[] = [];

    markers.forEach((m) => {
      const latlng: L.LatLngExpression = [m.lat, m.lng];
      boundsPoints.push(latlng);

      if (m.kind === 'approx' || mode === 'public') {
        // Public mode: ONLY approximate zone circles — never exact GPS pins
        const circle = L.circle(latlng, {
          radius: 360,
          color: '#173F35',
          weight: 1.5,
          opacity: 0.7,
          fillColor: '#5E8B76',
          fillOpacity: 0.22,
          dashArray: '5 5',
        });
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:150px;">
            <strong style="color:#173F35;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.sublabel ? `<div style="color:#55665E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#5E8B76;font-size:10px;margin-top:5px;">Zona aproximada protegida</div>
          </div>
        `;
        circle.bindPopup(popupHtml);
        circle.on('click', () => onSelectMarker?.(m.id));
        circle.addTo(layer);

        const dot = L.circleMarker(latlng, {
          radius: 6,
          color: '#FAF8F4',
          weight: 2,
          fillColor: '#173F35',
          fillOpacity: 0.9,
        });
        dot.bindPopup(popupHtml);
        dot.addTo(layer);
      } else {
        // Private / Picker mode: exact pins
        const isSelected = selectedId === m.id;
        if (m.kind === 'sighting') {
          sightingPath.push(latlng);
          if (m.accuracyMeters && m.accuracyMeters > 0) {
            L.circle(latlng, {
              radius: Math.min(250, Math.max(15, m.accuracyMeters)),
              color: '#B45309',
              weight: 1,
              opacity: 0.45,
              fillColor: '#B45309',
              fillOpacity: 0.08,
            }).addTo(layer);
          }
        }

        const marker = L.marker(latlng, {
          icon: createPinIcon(
            m.kind === 'home' ? 'home' : 'sighting',
            m.indexNumber ? String(m.indexNumber) : undefined,
            isSelected
          ),
        });
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:165px;">
            <strong style="color:#173F35;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.sublabel ? `<div style="color:#55665E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#55665E;font-size:10px;font-family:'IBM Plex Mono',monospace;margin-top:5px;">
              ${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}
            </div>
          </div>
        `;
        marker.bindPopup(popupHtml);
        marker.on('click', () => onSelectMarker?.(m.id));
        marker.addTo(layer);
      }
    });

    if (mode === 'private' && sightingPath.length > 1) {
      L.polyline(sightingPath, {
        color: '#B45309',
        weight: 2.5,
        opacity: 0.65,
        dashArray: '6 8',
      }).addTo(layer);
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], zoom, { animate: true });
    } else if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: true });
    } else {
      map.setView([center.lat, center.lng], zoom, { animate: true });
    }
  }, [markers, center.lat, center.lng, zoom, mode, selectedId, onSelectMarker]);

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-2xl overflow-hidden border border-[#E2DACB] ${heightClass}`}
      aria-label={
        mode === 'public'
          ? 'Mapa interactivo público de zonas aproximadas'
          : mode === 'private'
          ? 'Mapa privado exacto de avistamientos'
          : 'Selector de ubicación en el mapa'
      }
    />
  );
}
