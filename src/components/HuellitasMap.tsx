import L from 'leaflet';
import { Crosshair, Maximize2, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  kind: 'home' | 'sighting' | 'approx';
  indexNumber?: number;
  accuracyMeters?: number;
  /** Shows a live blinking radar beacon when the finder GPS is connected */
  pulsing?: boolean;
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

function createPinIcon(
  kind: 'home' | 'sighting',
  label?: string,
  selected = false,
  pulsing = false
): L.DivIcon {
  const isHome = kind === 'home';
  const bg = isHome ? '#173F35' : selected ? '#9A3412' : '#B45309';
  const ring = pulsing
    ? ''
    : selected
    ? 'box-shadow: 0 0 0 5px rgba(180,83,9,0.28); transform: scale(1.12);'
    : 'box-shadow: 0 4px 12px rgba(23,63,53,0.28);';
  const inner = isHome
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="#FAF8F4"><path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3l9-8z"/></svg>'
    : `<span style="color:#FAF8F4;font-weight:700;font-size:12px;font-family:'IBM Plex Mono',monospace;">${escapeHtml(label || '•')}</span>`;

  const pulseRings = pulsing
    ? '<span class="huellitas-gps-ring"></span><span class="huellitas-gps-ring huellitas-gps-ring-delayed"></span>'
    : '';
  const coreClass = pulsing ? 'huellitas-gps-core-blink' : '';

  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div class="huellitas-gps-pulse-wrap" style="width:42px;height:42px;">${pulseRings}<div class="${coreClass}" style="position:relative;z-index:2;width:34px;height:34px;border-radius:9999px;background:${bg};border:2.5px solid #FAF8F4;display:flex;align-items:center;justify-content:center;transition:transform 0.2s ease;${ring}">${inner}</div></div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    popupAnchor: [0, -22],
  });
}

function createPublicBeaconIcon(): L.DivIcon {
  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div class="huellitas-gps-pulse-wrap" style="width:36px;height:36px;"><span class="huellitas-gps-ring-green"></span><span class="huellitas-gps-ring-green huellitas-gps-ring-delayed"></span><div class="huellitas-gps-core-blink-green" style="position:relative;z-index:2;width:16px;height:16px;border-radius:9999px;background:#173F35;border:2.5px solid #FAF8F4;"></div></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -16],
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
  const leafletMarkersRef = useRef<Map<string, L.Layer & { openPopup?: () => L.Layer }>>(
    new Map()
  );
  const hasFittedInitialRef = useRef(false);
  const prevMarkerCountRef = useRef(0);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  const [currentZoom, setCurrentZoom] = useState(zoom);

  // Target marker for "Zoom to finder GPS": selected sighting/approx if chosen, else latest pulsing/sighting marker
  const finderMarkers = markers.filter((m) => m.kind === 'sighting' || (m.kind === 'approx' && m.pulsing));
  const hasPulsingFinder = markers.some((m) => m.pulsing);
  const focusTarget =
    (selectedId ? markers.find((m) => m.id === selectedId) : undefined) ||
    finderMarkers.find((m) => m.pulsing) ||
    finderMarkers[finderMarkers.length - 1] ||
    (mode === 'public' ? markers[0] : undefined);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      minZoom: 3,
      maxZoom: 19,
      scrollWheelZoom: false,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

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

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      window.clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasFittedInitialRef.current = false;
    };
    // Initialize map once; updates happen in the next effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleFitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markers.length === 1) {
      map.flyTo([markers[0].lat, markers[0].lng], zoom, { duration: 0.65 });
    } else if (markers.length > 1) {
      const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as L.LatLngExpression));
      map.flyToBounds(bounds, { padding: [44, 44], maxZoom: 16, duration: 0.65 });
    } else {
      map.flyTo([center.lat, center.lng], zoom, { duration: 0.65 });
    }
  }, [markers, center.lat, center.lng, zoom]);

  const handleZoomToFinder = useCallback(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    const targetZoom = mode === 'public' ? 16 : 19;
    map.flyTo([focusTarget.lat, focusTarget.lng], targetZoom, { duration: 0.8 });
    const layerRef = leafletMarkersRef.current.get(focusTarget.id);
    if (layerRef && typeof layerRef.openPopup === 'function') {
      window.setTimeout(() => {
        layerRef.openPopup?.();
      }, 450);
    }
    onSelectMarker?.(focusTarget.id);
  }, [focusTarget, mode, onSelectMarker]);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut();
  }, []);

  // Render markers and lines
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    leafletMarkersRef.current.clear();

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
          weight: m.pulsing ? 2 : 1.5,
          opacity: m.pulsing ? 0.85 : 0.7,
          fillColor: '#5E8B76',
          fillOpacity: m.pulsing ? 0.28 : 0.22,
          dashArray: m.pulsing ? undefined : '5 5',
        });
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:160px;">
            <strong style="color:#173F35;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.sublabel ? `<div style="color:#55665E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#5E8B76;font-size:10px;margin-top:5px;">
              ${m.pulsing ? 'GPS conectado · Zona aproximada protegida' : 'Zona aproximada protegida'}
            </div>
          </div>
        `;
        circle.bindPopup(popupHtml);
        circle.on('click', () => onSelectMarker?.(m.id));
        circle.addTo(layer);

        if (m.pulsing) {
          const beacon = L.marker(latlng, { icon: createPublicBeaconIcon() });
          beacon.bindPopup(popupHtml);
          beacon.on('click', () => onSelectMarker?.(m.id));
          beacon.addTo(layer);
          leafletMarkersRef.current.set(m.id, beacon);
        } else {
          const dot = L.circleMarker(latlng, {
            radius: 6,
            color: '#FAF8F4',
            weight: 2,
            fillColor: '#173F35',
            fillOpacity: 0.9,
          });
          dot.bindPopup(popupHtml);
          dot.addTo(layer);
          leafletMarkersRef.current.set(m.id, dot);
        }
      } else {
        // Private / Picker mode: exact pins
        const isSelected = selectedId === m.id;
        if (m.kind === 'sighting') {
          sightingPath.push(latlng);
          if (m.accuracyMeters && m.accuracyMeters > 0) {
            L.circle(latlng, {
              radius: Math.min(250, Math.max(3, m.accuracyMeters)),
              color: m.accuracyMeters <= 15 ? '#173F35' : '#B45309',
              weight: m.pulsing ? 1.5 : 1,
              opacity: m.pulsing ? 0.65 : 0.45,
              fillColor: m.accuracyMeters <= 15 ? '#5E8B76' : '#B45309',
              fillOpacity: m.pulsing ? 0.14 : 0.08,
            }).addTo(layer);
          }
        }

        const marker = L.marker(latlng, {
          icon: createPinIcon(
            m.kind === 'home' ? 'home' : 'sighting',
            m.indexNumber ? String(m.indexNumber) : undefined,
            isSelected,
            Boolean(m.pulsing)
          ),
          zIndexOffset: m.pulsing ? 1000 : isSelected ? 500 : 0,
        });
        const precisionText =
          m.accuracyMeters && m.accuracyMeters > 0
            ? ` · ±${Math.round(m.accuracyMeters)}m`
            : '';
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:180px;">
            <strong style="color:#173F35;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.pulsing ? `<div style="color:#B45309;font-size:10px;font-weight:600;margin-top:2px;">GPS conectado en el mapa${escapeHtml(precisionText)}</div>` : ''}
            ${m.sublabel ? `<div style="color:#55665E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#55665E;font-size:10px;font-family:'IBM Plex Mono',monospace;margin-top:5px;">
              ${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}${!m.pulsing ? escapeHtml(precisionText) : ''}
            </div>
          </div>
        `;
        marker.bindPopup(popupHtml);
        marker.on('click', () => onSelectMarker?.(m.id));
        marker.addTo(layer);
        leafletMarkersRef.current.set(m.id, marker);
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

    // Fit bounds on first load or when markers count changes; keep user zoom otherwise
    const countChanged = markers.length !== prevMarkerCountRef.current;
    prevMarkerCountRef.current = markers.length;

    if (!hasFittedInitialRef.current || countChanged) {
      hasFittedInitialRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], zoom, { animate: true });
      } else if (boundsPoints.length > 1) {
        const bounds = L.latLngBounds(boundsPoints);
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16, animate: true });
      } else {
        map.setView([center.lat, center.lng], zoom, { animate: true });
      }
    }
  }, [markers, center.lat, center.lng, zoom, mode, selectedId, onSelectMarker]);

  // Smoothly fly to selected sighting when owner/finder picks an item
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const target = markers.find((m) => m.id === selectedId);
    if (!target) return;
    const targetZoom = Math.max(map.getZoom(), mode === 'public' ? 15 : 17);
    map.flyTo([target.lat, target.lng], targetZoom, { duration: 0.7 });
    const layerRef = leafletMarkersRef.current.get(target.id);
    if (layerRef && typeof layerRef.openPopup === 'function') {
      window.setTimeout(() => layerRef.openPopup?.(), 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-[#E2DACB]">
      <div
        ref={containerRef}
        className={`w-full ${heightClass}`}
        aria-label={
          mode === 'public'
            ? 'Mapa interactivo público de zonas aproximadas'
            : mode === 'private'
            ? 'Mapa privado exacto de avistamientos'
            : 'Selector de ubicación en el mapa'
        }
      />

      {/* Custom Zoom & GPS Focus Controls */}
      <div className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
        <div className="flex flex-col rounded-xl bg-white/95 backdrop-blur-xs border border-[#E2DACB] shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Acercar mapa"
            aria-label="Acercar mapa"
            className="w-9 h-9 flex items-center justify-center text-[#173F35] hover:bg-[#E3ECE6] transition-colors border-b border-[#EFEAE0] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Alejar mapa"
            aria-label="Alejar mapa"
            className="w-9 h-9 flex items-center justify-center text-[#173F35] hover:bg-[#E3ECE6] transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {mode !== 'picker' && markers.length > 0 && (
          <button
            type="button"
            onClick={handleFitAll}
            title="Ver todos los puntos"
            aria-label="Ver todos los puntos"
            className="w-9 h-9 rounded-xl bg-white/95 backdrop-blur-xs border border-[#E2DACB] shadow-sm flex items-center justify-center text-[#173F35] hover:bg-[#E3ECE6] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}

        {mode !== 'picker' && focusTarget && (
          <button
            type="button"
            onClick={handleZoomToFinder}
            title="Acercar al GPS de quien encontró la mascota"
            aria-label="Acercar al GPS de quien encontró la mascota"
            className={`w-9 h-9 rounded-xl border shadow-sm flex items-center justify-center transition-colors cursor-pointer ${
              hasPulsingFinder
                ? 'bg-[#B45309] border-[#9A3412] text-[#FAF8F4] hover:bg-[#9A3412]'
                : 'bg-white/95 backdrop-blur-xs border-[#E2DACB] text-[#173F35] hover:bg-[#E3ECE6]'
            }`}
          >
            <Crosshair className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Live GPS Status Pill & Quick Zoom Button */}
      {mode !== 'picker' && (
        <div className="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2 max-w-[calc(100%-5.5rem)]">
          {hasPulsingFinder && focusTarget ? (
            <button
              type="button"
              onClick={handleZoomToFinder}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#173F35]/95 backdrop-blur-xs text-[#FAF8F4] text-[11px] font-medium shadow-sm hover:bg-[#102E26] transition-colors cursor-pointer"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FBBF24] opacity-85" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#F59E0B]" />
              </span>
              <span className="truncate">GPS conectado · Acercar</span>
            </button>
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur-xs border border-[#E2DACB] font-mono text-[10px] text-[#55665E] tabular-nums">
              Zoom {currentZoom}x
            </span>
          )}
        </div>
      )}
    </div>
  );
}
