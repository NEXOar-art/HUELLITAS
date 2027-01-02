import L from 'leaflet';
import { Crosshair, Loader2, LocateFixed, Maximize2, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PetSpecies, SPECIES_LABELS } from '../types';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  kind: 'home' | 'sighting' | 'approx';
  species?: PetSpecies;
  petName?: string;
  /** Resolved street + house number + neighborhood (private/picker popups) */
  address?: string;
  indexNumber?: number;
  accuracyMeters?: number;
  /** Shows a live blinking radar beacon when the finder GPS is connected */
  pulsing?: boolean;
  /** Optional safe image URL (data URL or https) displayed on the pin and popup */
  photoUrl?: string;
  /** Renders a public community sighting pin with photo right on the map */
  isCommunityEvent?: boolean;
}

export interface DeviceLocationPin {
  lat: number;
  lng: number;
  accuracyMeters: number;
  addressLabel?: string;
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
  /** Shows a compact "Mi ubicación" button in the map controls */
  onLocateDevice?: () => void;
  locatingDevice?: boolean;
  /** Renders the user's current device position on the map */
  deviceLocation?: DeviceLocationPin | null;
  /** One-shot fly-to target (increment seq to re-center on repeat taps) */
  focusCoords?: { lat: number; lng: number; zoom?: number; seq: number } | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isSafeImageUrl(url?: string): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  return /^https:\/\//i.test(trimmed);
}

function getSpeciesSvg(species: PetSpecies, accentColor: string, size = 20): string {
  if (species === 'perro') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <ellipse cx="4.8" cy="11.5" rx="2.6" ry="5" transform="rotate(-14 4.8 11.5)" fill="#FFFBF6"/>
      <ellipse cx="19.2" cy="11.5" rx="2.6" ry="5" transform="rotate(14 19.2 11.5)" fill="#FFFBF6"/>
      <path d="M6.8 9.2C6.8 5.9 9.1 4 12 4s5.2 1.9 5.2 5.2v4.6c0 3.3-2.3 5.8-5.2 5.8s-5.2-2.5-5.2-5.8V9.2z" fill="#FFFBF6"/>
      <circle cx="9.6" cy="10.4" r="1.2" fill="${accentColor}"/>
      <circle cx="14.4" cy="10.4" r="1.2" fill="${accentColor}"/>
      <path d="M10.4 13.4c0-.6.7-.9 1.6-.9s1.6.3 1.6.9c0 .7-.8 1.5-1.6 1.5s-1.6-.8-1.6-1.5z" fill="${accentColor}"/>
      <path d="M12 14.9v1.1M10.1 16.2c.6.8 1.3.9 1.9.3.6.6 1.3.5 1.9-.3" stroke="${accentColor}" stroke-width="1.2" stroke-linecap="round"/>
    </svg>`;
  }
  if (species === 'gato') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5.2 12.6L4.2 5.2c-.1-.7.6-1.2 1.2-.8l4.1 2.7c.8-.2 1.6-.3 2.5-.3s1.7.1 2.5.3l4.1-2.7c.6-.4 1.3.1 1.2.8l-1 7.4c0 3.9-2.9 6.8-6.8 6.8s-6.8-2.9-6.8-6.8z" fill="#FFFBF6"/>
      <circle cx="9.4" cy="12" r="1.2" fill="${accentColor}"/>
      <circle cx="14.6" cy="12" r="1.2" fill="${accentColor}"/>
      <path d="M11 14.1h2l-1 1.2z" fill="${accentColor}"/>
      <path d="M6.4 14.2H2.8M6.6 15.8l-3.2 1M17.6 14.2h3.6M17.4 15.8l3.2 1" stroke="#FFFBF6" stroke-width="1.35" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="7" cy="9.5" r="2" fill="#FFFBF6"/>
    <circle cx="10.4" cy="6.6" r="2" fill="#FFFBF6"/>
    <circle cx="13.6" cy="6.6" r="2" fill="#FFFBF6"/>
    <circle cx="17" cy="9.5" r="2" fill="#FFFBF6"/>
    <path d="M12 11.2c-2.6 0-4.8 2.2-4.8 4.4 0 1.6 1.2 2.6 2.8 2.6.8 0 1.4-.3 2-.3s1.2.3 2 .3c1.6 0 2.8-1 2.8-2.6 0-2.2-2.2-4.4-4.8-4.4z" fill="#FFFBF6"/>
  </svg>`;
}

function createPinIcon(
  kind: 'home' | 'sighting',
  label?: string,
  selected = false,
  pulsing = false,
  species?: PetSpecies
): L.DivIcon {
  const isHome = kind === 'home';
  const bg = isHome ? '#0E6E68' : selected ? '#B33628' : '#D44A3A';
  const ring = pulsing
    ? ''
    : selected
    ? 'box-shadow: 0 0 0 5px rgba(180,83,9,0.28); transform: scale(1.12);'
    : 'box-shadow: 0 4px 12px rgba(23,63,53,0.28);';
  const coreSize = !isHome && species ? 38 : 34;
  const inner = isHome
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="#FFFBF6"><path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3l9-8z"/></svg>'
    : species
    ? getSpeciesSvg(species, bg, 22)
    : `<span style="color:#FFFBF6;font-weight:700;font-size:12px;font-family:'IBM Plex Mono',monospace;">${escapeHtml(label || '•')}</span>`;

  const indexBadge =
    !isHome && species && label
      ? `<span style="position:absolute;top:-4px;right:-4px;z-index:3;min-width:17px;height:17px;padding:0 4px;border-radius:9999px;background:#0E6E68;color:#FFFBF6;border:1.5px solid #FFFBF6;font-size:9px;font-weight:700;font-family:'IBM Plex Mono',monospace;display:flex;align-items:center;justify-content:center;line-height:1;">${escapeHtml(label)}</span>`
      : '';

  const pulseRings = pulsing
    ? '<span class="huellitas-gps-ring"></span><span class="huellitas-gps-ring huellitas-gps-ring-delayed"></span>'
    : '';
  const coreClass = pulsing ? 'huellitas-gps-core-blink' : '';

  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div class="huellitas-gps-pulse-wrap" style="width:46px;height:46px;">${pulseRings}<div class="${coreClass}" style="position:relative;z-index:2;width:${coreSize}px;height:${coreSize}px;border-radius:9999px;background:${bg};border:2.5px solid #FFFBF6;display:flex;align-items:center;justify-content:center;transition:transform 0.2s ease;${ring}">${inner}</div>${indexBadge}</div>`,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
    popupAnchor: [0, -24],
  });
}

function createPublicBeaconIcon(species?: PetSpecies, pulsing = true): L.DivIcon {
  if (!species) {
    return L.divIcon({
      className: 'huellitas-pin',
      html: `<div class="huellitas-gps-pulse-wrap" style="width:36px;height:36px;"><span class="huellitas-gps-ring-green"></span><span class="huellitas-gps-ring-green huellitas-gps-ring-delayed"></span><div class="huellitas-gps-core-blink-green" style="position:relative;z-index:2;width:16px;height:16px;border-radius:9999px;background:#0E6E68;border:2.5px solid #FFFBF6;"></div></div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -16],
    });
  }

  const size = pulsing ? 38 : 32;
  const wrapSize = pulsing ? 46 : 36;
  const pulseRings = pulsing
    ? '<span class="huellitas-gps-ring-green"></span><span class="huellitas-gps-ring-green huellitas-gps-ring-delayed"></span>'
    : '';
  const coreClass = pulsing ? 'huellitas-gps-core-blink-green' : '';
  const iconSvg = getSpeciesSvg(species, '#0E6E68', pulsing ? 22 : 18);

  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div class="huellitas-gps-pulse-wrap" style="width:${wrapSize}px;height:${wrapSize}px;">${pulseRings}<div class="${coreClass}" style="position:relative;z-index:2;width:${size}px;height:${size}px;border-radius:9999px;background:#0E6E68;border:2.5px solid #FFFBF6;box-shadow:0 4px 12px rgba(23,63,53,0.3);display:flex;align-items:center;justify-content:center;">${iconSvg}</div></div>`,
    iconSize: [wrapSize, wrapSize],
    iconAnchor: [wrapSize / 2, wrapSize / 2],
    popupAnchor: [0, -(wrapSize / 2)],
  });
}

function createCommunityPhotoIcon(
  photoUrl: string | undefined,
  species: PetSpecies | undefined,
  selected: boolean
): L.DivIcon {
  const accent = species === 'gato' ? '#D97706' : species === 'otro' ? '#0E6E68' : '#D44A3A';
  const safePhoto = isSafeImageUrl(photoUrl) ? photoUrl : null;
  const size = selected ? 52 : 46;
  const wrap = 58;
  const shadow = selected
    ? 'box-shadow:0 0 0 5px rgba(244,107,92,0.3),0 8px 18px rgba(38,32,29,0.28);transform:scale(1.06);'
    : 'box-shadow:0 4px 14px rgba(38,32,29,0.3);';

  const coreInner = safePhoto
    ? `<img src="${escapeHtml(safePhoto)}" alt="Foto de avistamiento" style="width:100%;height:100%;object-fit:cover;border-radius:9999px;display:block;" />`
    : getSpeciesSvg(species || 'otro', accent, 24);

  const badgeIcon = species
    ? getSpeciesSvg(species, accent, 12)
    : '';

  const speciesBadge = species
    ? `<span style="position:absolute;right:0;bottom:0;z-index:3;width:20px;height:20px;border-radius:9999px;background:${accent};border:2px solid #FFFBF6;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.22);">${badgeIcon}</span>`
    : '';

  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div class="huellitas-gps-pulse-wrap" style="width:${wrap}px;height:${wrap}px;position:relative;"><span class="huellitas-gps-ring"></span><div style="position:relative;z-index:2;width:${size}px;height:${size}px;border-radius:9999px;background:${safePhoto ? '#FFFBF6' : accent};border:3px solid ${safePhoto ? '#FFFBF6' : '#FFFBF6'};outline:2px solid ${accent};overflow:hidden;display:flex;align-items:center;justify-content:center;transition:transform 0.2s ease;${shadow}">${coreInner}</div>${speciesBadge}</div>`,
    iconSize: [wrap, wrap],
    iconAnchor: [wrap / 2, wrap / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}

function createDeviceLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'huellitas-pin',
    html: `<div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping" style="position:absolute;inset:2px;border-radius:9999px;background:rgba(37,99,235,0.4);"></span>
      <span style="position:relative;z-index:2;width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(37,99,235,0.45);"></span>
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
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
  onLocateDevice,
  locatingDevice = false,
  deviceLocation = null,
  focusCoords = null,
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
      scrollWheelZoom: true,
      wheelDebounceTime: 60,
      wheelPxPerZoomLevel: 80,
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

      if (m.isCommunityEvent) {
        // Public 1-click community sighting: show circular photo pin right on the map
        const isSelected = selectedId === m.id;
        const accent = m.species === 'gato' ? '#D97706' : m.species === 'otro' ? '#0E6E68' : '#D44A3A';
        const circle = L.circle(latlng, {
          radius: 140,
          color: accent,
          weight: isSelected ? 2 : 1.5,
          opacity: isSelected ? 0.8 : 0.55,
          fillColor: accent,
          fillOpacity: isSelected ? 0.18 : 0.12,
        });
        const safePhoto = isSafeImageUrl(m.photoUrl) ? m.photoUrl : null;
        const photoHtml = safePhoto
          ? `<div style="width:100%;max-width:210px;height:132px;border-radius:10px;overflow:hidden;margin-bottom:7px;background:#F8EFE4;border:1px solid #E8D9C8;"><img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(m.label)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : '';
        const addressHtml = m.address
          ? `<div style="color:#26201D;font-size:11px;font-weight:500;margin-top:3px;line-height:1.35;">${escapeHtml(m.address)}</div>`
          : '';
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:175px;max-width:220px;">
            ${photoHtml}
            <strong style="color:${accent};font-size:13px;">${escapeHtml(m.label)}</strong>
            ${addressHtml}
            ${m.sublabel ? `<div style="color:#63564E;font-size:11px;margin-top:3px;line-height:1.35;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#0E6E68;font-size:10px;font-weight:600;margin-top:5px;">
              Reporte comunitario · Visible para todos
            </div>
          </div>
        `;
        circle.bindPopup(popupHtml);
        circle.on('click', () => onSelectMarker?.(m.id));
        circle.addTo(layer);

        const pin = L.marker(latlng, {
          icon: createCommunityPhotoIcon(m.photoUrl, m.species, isSelected),
          zIndexOffset: isSelected ? 1100 : 600,
        });
        pin.bindPopup(popupHtml);
        pin.on('click', () => onSelectMarker?.(m.id));
        pin.addTo(layer);
        leafletMarkersRef.current.set(m.id, pin);
      } else if (m.kind === 'approx' || mode === 'public') {
        // Public mode: ONLY approximate zone circles — never exact GPS pins
        const circle = L.circle(latlng, {
          radius: 360,
          color: '#0E6E68',
          weight: m.pulsing ? 2 : 1.5,
          opacity: m.pulsing ? 0.85 : 0.7,
          fillColor: '#14857C',
          fillOpacity: m.pulsing ? 0.28 : 0.22,
          dashArray: m.pulsing ? undefined : '5 5',
        });
        const speciesText = m.species ? `${SPECIES_LABELS[m.species]} · ` : '';
        const safePhoto = isSafeImageUrl(m.photoUrl) ? m.photoUrl : null;
        const photoHtml = safePhoto
          ? `<div style="width:100%;max-width:190px;height:110px;border-radius:10px;overflow:hidden;margin-bottom:6px;background:#F8EFE4;"><img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(m.label)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : '';
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:160px;">
            ${photoHtml}
            <strong style="color:#0E6E68;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.sublabel ? `<div style="color:#63564E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#14857C;font-size:10px;margin-top:5px;">
              ${escapeHtml(speciesText)}${m.pulsing ? 'GPS conectado · Zona aproximada protegida' : 'Zona aproximada protegida'}
            </div>
          </div>
        `;
        circle.bindPopup(popupHtml);
        circle.on('click', () => onSelectMarker?.(m.id));
        circle.addTo(layer);

        if (m.pulsing || m.species) {
          const beacon = L.marker(latlng, {
            icon: createPublicBeaconIcon(m.species, Boolean(m.pulsing)),
            zIndexOffset: m.pulsing ? 900 : 200,
          });
          beacon.bindPopup(popupHtml);
          beacon.on('click', () => onSelectMarker?.(m.id));
          beacon.addTo(layer);
          leafletMarkersRef.current.set(m.id, beacon);
        } else {
          const dot = L.circleMarker(latlng, {
            radius: 6,
            color: '#FFFBF6',
            weight: 2,
            fillColor: '#0E6E68',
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
              color: m.accuracyMeters <= 15 ? '#0E6E68' : '#D44A3A',
              weight: m.pulsing ? 1.5 : 1,
              opacity: m.pulsing ? 0.65 : 0.45,
              fillColor: m.accuracyMeters <= 15 ? '#14857C' : '#D44A3A',
              fillOpacity: m.pulsing ? 0.14 : 0.08,
            }).addTo(layer);
          }
        }

        const marker = L.marker(latlng, {
          icon: createPinIcon(
            m.kind === 'home' ? 'home' : 'sighting',
            m.indexNumber ? String(m.indexNumber) : undefined,
            isSelected,
            Boolean(m.pulsing),
            m.kind === 'sighting' ? m.species : undefined
          ),
          zIndexOffset: m.pulsing ? 1000 : isSelected ? 500 : 0,
        });
        const precisionText =
          m.accuracyMeters && m.accuracyMeters > 0
            ? ` · ±${Math.round(m.accuracyMeters)}m`
            : '';
        const speciesTag =
          m.kind === 'sighting' && m.species ? `${SPECIES_LABELS[m.species]} · ` : '';
        const addressHtml = m.address
          ? `<div style="color:#26201D;font-size:11px;font-weight:500;margin-top:4px;line-height:1.35;">${escapeHtml(m.address)}</div>`
          : '';
        const safePrivPhoto = isSafeImageUrl(m.photoUrl) ? m.photoUrl : null;
        const privPhotoHtml = safePrivPhoto
          ? `<div style="width:100%;max-width:200px;height:120px;border-radius:10px;overflow:hidden;margin-bottom:6px;background:#F8EFE4;"><img src="${escapeHtml(safePrivPhoto)}" alt="${escapeHtml(m.label)}" style="width:100%;height:100%;object-fit:cover;display:block;" /></div>`
          : '';
        const popupHtml = `
          <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:190px;">
            ${privPhotoHtml}
            <strong style="color:#0E6E68;font-size:13px;">${escapeHtml(m.label)}</strong>
            ${m.pulsing ? `<div style="color:#D44A3A;font-size:10px;font-weight:600;margin-top:2px;">${escapeHtml(speciesTag)}GPS conectado en el mapa${escapeHtml(precisionText)}</div>` : ''}
            ${addressHtml}
            ${m.sublabel ? `<div style="color:#63564E;font-size:11px;margin-top:3px;">${escapeHtml(m.sublabel)}</div>` : ''}
            <div style="color:#63564E;font-size:10px;font-family:'IBM Plex Mono',monospace;margin-top:5px;">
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
        color: '#D44A3A',
        weight: 2.5,
        opacity: 0.65,
        dashArray: '6 8',
      }).addTo(layer);
    }

    // Optional live device location marker (distinct blue dot + accuracy halo)
    if (
      deviceLocation &&
      Number.isFinite(deviceLocation.lat) &&
      Number.isFinite(deviceLocation.lng)
    ) {
      const devLatLng: L.LatLngExpression = [deviceLocation.lat, deviceLocation.lng];
      if (deviceLocation.accuracyMeters > 0) {
        L.circle(devLatLng, {
          radius: Math.min(250, Math.max(8, deviceLocation.accuracyMeters)),
          color: '#2563EB',
          weight: 1.5,
          opacity: 0.55,
          fillColor: '#3B82F6',
          fillOpacity: 0.14,
        }).addTo(layer);
      }
      const addrLine = deviceLocation.addressLabel
        ? `<div style="color:#26201D;font-size:11px;margin-top:3px;line-height:1.35;">${escapeHtml(deviceLocation.addressLabel)}</div>`
        : '';
      const devMarker = L.marker(devLatLng, {
        icon: createDeviceLocationIcon(),
        zIndexOffset: 1200,
      });
      devMarker.bindPopup(`
        <div style="font-family:'Plus Jakarta Sans',sans-serif;min-width:165px;">
          <strong style="color:#1D4ED8;font-size:12px;">Tu ubicación actual</strong>
          ${addrLine}
          <div style="color:#63564E;font-size:10px;font-family:'IBM Plex Mono',monospace;margin-top:4px;">
            Precisión aprox. ±${Math.round(deviceLocation.accuracyMeters)} m
          </div>
        </div>
      `);
      devMarker.addTo(layer);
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
      } else if (deviceLocation) {
        map.setView([deviceLocation.lat, deviceLocation.lng], Math.max(zoom, 15), { animate: true });
      } else {
        map.setView([center.lat, center.lng], zoom, { animate: true });
      }
    }
  }, [markers, center.lat, center.lng, zoom, mode, selectedId, onSelectMarker, deviceLocation]);

  // Smoothly fly to explicitly requested device location or coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoords) return;
    map.flyTo([focusCoords.lat, focusCoords.lng], focusCoords.zoom ?? 17, {
      duration: 0.75,
    });
  }, [focusCoords]);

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
    <div className="relative w-full rounded-2xl overflow-hidden border border-[#E8D9C8]">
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
        <div className="flex flex-col rounded-xl bg-white/95 backdrop-blur-xs border border-[#E8D9C8] shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Acercar mapa"
            aria-label="Acercar mapa"
            className="w-9 h-9 flex items-center justify-center text-[#0E6E68] hover:bg-[#E0F4F1] transition-colors border-b border-[#F8EFE4] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Alejar mapa"
            aria-label="Alejar mapa"
            className="w-9 h-9 flex items-center justify-center text-[#0E6E68] hover:bg-[#E0F4F1] transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {onLocateDevice && (
          <button
            type="button"
            onClick={onLocateDevice}
            disabled={locatingDevice}
            title="Centrar en mi ubicación actual"
            aria-label="Centrar en mi ubicación actual"
            className={`w-9 h-9 rounded-xl border shadow-sm flex items-center justify-center transition-colors cursor-pointer disabled:opacity-70 ${
              deviceLocation
                ? 'bg-[#2563EB] border-[#1D4ED8] text-white hover:bg-[#1D4ED8]'
                : 'bg-white/95 backdrop-blur-xs border-[#E8D9C8] text-[#0E6E68] hover:bg-[#E0F4F1]'
            }`}
          >
            {locatingDevice ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LocateFixed className="w-4 h-4" />
            )}
          </button>
        )}

        {mode !== 'picker' && markers.length > 0 && (
          <button
            type="button"
            onClick={handleFitAll}
            title="Ver todos los puntos"
            aria-label="Ver todos los puntos"
            className="w-9 h-9 rounded-xl bg-white/95 backdrop-blur-xs border border-[#E8D9C8] shadow-sm flex items-center justify-center text-[#0E6E68] hover:bg-[#E0F4F1] transition-colors cursor-pointer"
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
                ? 'bg-[#D44A3A] border-[#B33628] text-[#FFFBF6] hover:bg-[#B33628]'
                : 'bg-white/95 backdrop-blur-xs border-[#E8D9C8] text-[#0E6E68] hover:bg-[#E0F4F1]'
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
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0E6E68]/95 backdrop-blur-xs text-[#FFFBF6] text-[11px] font-medium shadow-sm hover:bg-[#0A5652] transition-colors cursor-pointer"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FBBF24] opacity-85" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#F59E0B]" />
              </span>
              <span className="truncate">
                {(() => {
                  const statusLabel =
                    focusTarget.species === 'perro'
                      ? 'Perro localizado'
                      : focusTarget.species === 'gato'
                      ? 'Gato localizado'
                      : focusTarget.species === 'otro'
                      ? 'Mascota localizada'
                      : 'GPS conectado';
                  const namePrefix = focusTarget.petName?.trim()
                    ? `${focusTarget.petName.trim()} · `
                    : '';
                  return `${namePrefix}${statusLabel} · Acercar`;
                })()}
              </span>
            </button>
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur-xs border border-[#E8D9C8] font-mono text-[10px] text-[#63564E] tabular-nums">
              Zoom {currentZoom}x
            </span>
          )}
        </div>
      )}
    </div>
  );
}
