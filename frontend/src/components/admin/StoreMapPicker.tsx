'use client';

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, Maximize2, Minimize2 } from 'lucide-react';

interface StoreMapPickerProps {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  onChange: (lat: number, lng: number) => void;
  onReady?: () => void;
}

export default function StoreMapPicker({
  latitude,
  longitude,
  accuracy,
  onChange,
  onReady,
}: StoreMapPickerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  const onReadyRef = useRef(onReady);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
    onReadyRef.current = onReady;
  }, [onChange, onReady]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
      zoom: 17,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'sp-custom-map-pin',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#007D69;border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 3px 10px rgba(0,0,0,0.3);"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    const marker = L.marker([latitude, longitude], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    const t1 = setTimeout(() => {
      map.invalidateSize();
      onReadyRef.current?.();
    }, 100);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }

    return () => {
      clearTimeout(t1);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    marker.setLatLng([latitude, longitude]);
    map.setView([latitude, longitude], map.getZoom(), { animate: true });
    map.invalidateSize();

    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }
    if (typeof accuracy === 'number' && accuracy > 0) {
      circleRef.current = L.circle([latitude, longitude], {
        radius: accuracy,
        color: '#007D69',
        fillColor: '#007D69',
        fillOpacity: 0.12,
        weight: 1,
      }).addTo(map);
    }
  }, [latitude, longitude, accuracy]);

  useEffect(() => {
    const t = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 120);
    return () => clearTimeout(t);
  }, [fullscreen]);

  const handleRecenter = () => {
    mapRef.current?.setView([latitude, longitude], 17, { animate: true });
    mapRef.current?.invalidateSize();
  };

  return (
    <div
      ref={wrapperRef}
      className={
        fullscreen
          ? 'fixed inset-4 z-[900] rounded-[16px] overflow-hidden border border-[#E3E9E7] bg-white shadow-2xl'
          : 'relative w-full h-[320px] rounded-[14px] overflow-hidden border border-[#E3E9E7] bg-[#F5F7F8]'
      }
    >
      <div ref={containerRef} className="w-full h-full z-10" />
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-2">
        <button
          type="button"
          onClick={handleRecenter}
          title="Recenter map on store pin"
          className="h-9 px-3 rounded-lg bg-white border border-[#E3E9E7] shadow-sm text-xs font-semibold text-[#172E2B] inline-flex items-center gap-1.5 hover:bg-[#F6F8F9]"
        >
          <LocateFixed className="w-3.5 h-3.5 text-[#007D69]" />
          <span>Recenter</span>
        </button>
        <button
          type="button"
          onClick={() => setFullscreen((v) => !v)}
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          className="h-9 w-9 rounded-lg bg-white border border-[#E3E9E7] shadow-sm text-[#172E2B] inline-flex items-center justify-center hover:bg-[#F6F8F9]"
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
