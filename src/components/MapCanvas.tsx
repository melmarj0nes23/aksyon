import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Layers, LocateFixed, Loader2, Map as MapIcon } from 'lucide-react';
import type { CivicReport, Lgu } from '../lib/types';
import { STATUS_LABELS } from '../lib/i18n';
import { CATEGORY_MAP } from '../lib/categories';

interface MapCanvasProps {
  lgu: Lgu;
  reports: CivicReport[];
  selectedReportId: string | null;
  onSelectReport: (report: CivicReport) => void;
  showWelcome?: boolean;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  onUserLocate?: (coords: { lat: number; lng: number }) => void;
  userLocation?: { lat: number; lng: number } | null;
  showAllPins?: boolean;
}

const PH_BOUNDS: [[number, number], [number, number]] = [
  [116.4, 4.5],
  [127.2, 21.1],
];

// Rich full-color OpenFreeMap Liberty vector style (no API key required)
const LIBERTY_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// Free Esri World Imagery satellite raster style (no API key required)
const SATELLITE_MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: 'Satellite: Esri, Maxar, Earthstar Geographics',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-satellite-layer',
      type: 'raster',
      source: 'esri-satellite',
      minzoom: 0,
      maxzoom: 22,
    },
  ],
};

export const MapCanvas: React.FC<MapCanvasProps> = ({
  lgu,
  reports,
  selectedReportId,
  onSelectReport,
  showWelcome = false,
  pickMode = false,
  pickedCoords = null,
  onPickCoords,
  onUserLocate,
  userLocation = null,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const justLocatedRef = useRef(false);
  const pickModeRef = useRef(pickMode);
  const onPickCoordsRef = useRef(onPickCoords);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'street' | 'satellite'>('street');

  const toggleMapMode = () => {
    const next = mapMode === 'street' ? 'satellite' : 'street';
    setMapMode(next);
    const map = mapRef.current;
    if (map) {
      map.setStyle(next === 'satellite' ? SATELLITE_MAP_STYLE : LIBERTY_MAP_STYLE);
    }
  };

  const placeUserMarkerAndFly = (coords: { lat: number; lng: number }, forceNonWelcomePadding = false) => {
    const map = mapRef.current;
    if (!map) return;
    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.setAttribute('aria-label', 'Your exact location');
      el.style.width = '18px';
      el.style.height = '18px';
      el.style.borderRadius = '9999px';
      el.style.background = '#2563EB';
      el.style.border = '3px solid #FFFFFF';
      el.style.boxShadow = '0 0 0 7px rgba(37, 99, 235, 0.24), 0 4px 12px rgba(0, 0, 0, 0.22)';
      userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([coords.lng, coords.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([coords.lng, coords.lat]);
    }
    const isDesktop = window.innerWidth >= 900;
    map.flyTo({
      center: [coords.lng, coords.lat],
      zoom: 16,
      padding:
        isDesktop && (forceNonWelcomePadding || !showWelcome)
          ? { left: 496, top: 80, right: 40, bottom: 40 }
          : { left: 24, top: 72, right: 24, bottom: 80 },
      duration: 900,
      essential: true,
    });
  };

  useEffect(() => {
    if (!userLocation) return;
    justLocatedRef.current = true;
    placeUserMarkerAndFly(userLocation, true);
  }, [userLocation]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocError('Geolocation is not supported by this browser.');
      setTimeout(() => setLocError(null), 3000);
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        placeUserMarkerAndFly(coords);
        justLocatedRef.current = true;
        onUserLocate?.(coords);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocError('Location permission denied or unavailable.');
        setTimeout(() => setLocError(null), 3200);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);

  useEffect(() => {
    onPickCoordsRef.current = onPickCoords;
  }, [onPickCoords]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const isDesktop = window.innerWidth >= 900;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: LIBERTY_MAP_STYLE,
      center: [122.0, 12.6],
      zoom: 5.1,
      attributionControl: { compact: true },
    });

    if (showWelcome) {
      map.fitBounds(PH_BOUNDS, {
        padding: isDesktop
          ? { left: 580, top: 36, right: 60, bottom: 36 }
          : { left: 20, top: 28, right: 20, bottom: 290 },
        duration: 0,
      });
    }

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.on('click', (e) => {
      if (pickModeRef.current && onPickCoordsRef.current) {
        onPickCoordsRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      pickMarkerRef.current?.remove();
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Frame entire Philippines on welcome, fly to selected LGU once active
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const isDesktop = window.innerWidth >= 900;
    if (showWelcome) {
      map.fitBounds(PH_BOUNDS, {
        padding: isDesktop
          ? { left: 580, top: 36, right: 60, bottom: 36 }
          : { left: 20, top: 28, right: 20, bottom: 290 },
        duration: 900,
      });
      return;
    }
    if (justLocatedRef.current) {
      justLocatedRef.current = false;
      return;
    }
    map.flyTo({
      center: [lgu.center_lng, lgu.center_lat],
      zoom: lgu.zoom,
      padding: isDesktop ? { left: 496, top: 80, right: 40, bottom: 40 } : { left: 16, top: 64, right: 16, bottom: 260 },
      duration: 900,
      essential: true,
    });
  }, [showWelcome, lgu.id, lgu.center_lat, lgu.center_lng, lgu.zoom]);

  // Focus on selected report marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedReportId) return;
    const target = reports.find((r) => r.id === selectedReportId);
    if (!target) return;
    const isDesktop = window.innerWidth >= 900;
    map.flyTo({
      center: [target.lng, target.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      padding: isDesktop ? { left: 496, top: 80, right: 40, bottom: 40 } : { left: 16, top: 64, right: 16, bottom: 320 },
      duration: 700,
    });
  }, [selectedReportId, reports]);

  // Sync report markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(reports.map((r) => r.id));
    markersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });

    for (const report of reports) {
      const isSelected = report.id === selectedReportId;
      const statusMeta = STATUS_LABELS[report.official_status];
      const catMeta = CATEGORY_MAP[report.category_id];

      let marker = markersRef.current.get(report.id);
      if (!marker) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', report.title);
        el.onclick = (ev) => {
          ev.stopPropagation();
          onSelectReport(report);
        };
        marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([report.lng, report.lat])
          .addTo(map);
        markersRef.current.set(report.id, marker);
      } else {
        marker.setLngLat([report.lng, report.lat]);
      }

      const el = marker.getElement();
      const size = showWelcome ? 14 : isSelected ? 38 : 28;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.borderRadius = '9999px';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.background = showWelcome ? statusMeta.dot : isSelected ? '#C81E28' : '#FFFFFF';
      el.style.border = showWelcome
        ? '2px solid #FFFFFF'
        : isSelected
          ? '3px solid #FFFFFF'
          : `2.5px solid ${statusMeta.dot}`;
      el.style.boxShadow = showWelcome
        ? `0 0 0 4px rgba(200, 30, 40, 0.14), 0 3px 8px rgba(17, 20, 24, 0.16)`
        : isSelected
          ? '0 0 0 5px rgba(200, 30, 40, 0.24), 0 8px 20px rgba(0, 0, 0, 0.22)'
          : '0 4px 12px rgba(17, 20, 24, 0.18)';
      el.style.transition = 'transform 160ms ease, box-shadow 160ms ease';
      el.style.zIndex = isSelected ? '20' : '5';
      el.title = `${catMeta.label_en} · ${report.barangay}`;
      el.innerHTML = showWelcome
        ? ''
        : `<span style="width:${isSelected ? 11 : 9}px;height:${isSelected ? 11 : 9}px;border-radius:9999px;background:${
            isSelected ? '#FFFFFF' : statusMeta.dot
          };display:block;"></span>`;
    }
  }, [reports, selectedReportId, onSelectReport, showWelcome]);

  // Sync pin-picker marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.getCanvas().style.cursor = pickMode ? 'crosshair' : '';

    if (pickMode && pickedCoords) {
      if (!pickMarkerRef.current) {
        const el = document.createElement('div');
        el.style.width = '24px';
        el.style.height = '24px';
        el.style.borderRadius = '9999px';
        el.style.background = '#C81E28';
        el.style.border = '3px solid #FFFFFF';
        el.style.boxShadow = '0 0 0 6px rgba(200,30,40,0.22), 0 6px 18px rgba(0,0,0,0.25)';
        pickMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([pickedCoords.lng, pickedCoords.lat])
          .addTo(map);
      } else {
        pickMarkerRef.current.setLngLat([pickedCoords.lng, pickedCoords.lat]);
      }
    } else if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }
  }, [pickMode, pickedCoords]);

  return (
    <>
      <div ref={containerRef} className="fixed inset-0 w-full h-full z-0" aria-label="Interactive LGU issue map" />
      <div className="fixed top-[max(88px,calc(env(safe-area-inset-top)+76px))] md:top-auto md:bottom-[24px] right-3 md:right-7 z-20 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          title="Show my exact location"
          aria-label="Show my exact location"
          className="press w-[34px] h-[34px] rounded-xl bg-white/95 hover:bg-white border border-[#15171A]/12 shadow-[0_6px_20px_rgba(17,20,24,0.08)] flex items-center justify-center text-[#15171A] hover:text-[#2563EB] cursor-pointer disabled:opacity-60"
        >
          {locating ? <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" /> : <LocateFixed className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={toggleMapMode}
          title={mapMode === 'satellite' ? 'Switch to Street Map' : 'Switch to Satellite View'}
          aria-label={mapMode === 'satellite' ? 'Switch to Street Map' : 'Switch to Satellite View'}
          className={`press w-[34px] h-[34px] rounded-xl border shadow-[0_6px_20px_rgba(17,20,24,0.08)] flex items-center justify-center cursor-pointer ${
            mapMode === 'satellite'
              ? 'bg-[#15171A] text-white border-[#15171A]'
              : 'bg-white/95 hover:bg-white text-[#15171A] border-[#15171A]/12 hover:text-[#C81E28]'
          }`}
        >
          {mapMode === 'satellite' ? <MapIcon className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
        </button>
        {locError && (
          <div className="px-3 py-1.5 rounded-xl bg-[#15171A]/90 text-white text-[12px] font-medium shadow-lg whitespace-nowrap">
            {locError}
          </div>
        )}
      </div>
    </>
  );
};
