// Web only: maplibre-gl has no iOS or Android build. The phone app gets a TrashMap.native.tsx
// with the same props, using @maplibre/maplibre-react-native.
import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';

import {
  GeolocateControl,
  Map as MapLibre,
  Marker,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';

import { centerOf, toGeoJSON, type Spot } from './heat';
import { color, LEVELS } from './theme';

// Copied into public/ on npm install, because Metro does not bundle the worker.
// Relative to the page, because the live site sits under /cleanup/.
setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).href);

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const START = { center: [72.8262, 19.1185] as [number, number], zoom: 12.6 };

// Positron's grey map, repainted. First match on the layer id wins.
const PAINT: [match: RegExp, color: string][] = [
  [/^background$/, '#D9DEF4'],
  [/^water$/, '#9CB9F5'],
  [/^waterway$/, '#9CB9F5'],
  [/^(park|landcover_wood)$/, '#C7DCD6'],
  [/^(landuse_residential|building)$/, '#CED4EF'],
  [/^(road_area_pier|road_pier)$/, '#D9DEF4'],
  [/^highway_.*_inner$/, '#FFFFFF'],
  [/^(highway|tunnel)_.*casing$/, '#B6BEE4'],
  [/^(highway|tunnel)_/, '#EDF0FC'],
  [/^railway/, '#B6BEE4'],
];

function repaint(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.filter((layer) => !/shield/.test(layer.id)).map((layer) => {
      if (layer.type === 'symbol') {
        const paint = { ...layer.paint, 'text-color': '#4A4F80', 'text-halo-color': '#F4F6FF', 'text-halo-width': 1.4 };
        return { ...layer, paint };
      }
      const match = PAINT.find(([pattern]) => pattern.test(layer.id));
      return match ? ({ ...layer, paint: { ...layer.paint, [`${layer.type}-color`]: match[1] } } as typeof layer) : layer;
    }),
  };
}

const byLevel = (key: 'fill' | 'edge') =>
  ['match', ['get', 'level'], ...Object.entries(LEVELS).flatMap(([level, c]) => [level, c[key]]), color.blue] as unknown as ExpressionSpecification;

function addSpotLayers(map: MapLibre) {
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
  const isHexagon: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
  const isCentre: ExpressionSpecification = ['==', ['geometry-type'], 'Point'];

  map.addSource('spots', { type: 'geojson', data: toGeoJSON([]) });
  map.addLayer({ id: 'spot-fill', type: 'fill', source: 'spots', filter: isHexagon, paint: { 'fill-color': byLevel('fill'), 'fill-opacity': 0.8 } }, firstLabel);
  map.addLayer({ id: 'spot-edge', type: 'line', source: 'spots', filter: isHexagon, layout: { 'line-join': 'round' }, paint: { 'line-color': byLevel('edge'), 'line-width': 1.5 } }, firstLabel);
  // Hexagons shrink to a few pixels when zoomed out, so dots take over.
  map.addLayer({ id: 'spot-dot', type: 'circle', source: 'spots', filter: isCentre, maxzoom: 11, paint: { 'circle-color': byLevel('fill'), 'circle-stroke-color': byLevel('edge'), 'circle-stroke-width': 1, 'circle-radius': 5 } });
  map.addLayer({ id: 'spot-selected', type: 'line', source: 'spots', filter: false, layout: { 'line-join': 'round' }, paint: { 'line-color': color.blue, 'line-width': 4 } });
  map.addLayer({
    id: 'spot-count',
    type: 'symbol',
    source: 'spots',
    minzoom: 12.4,
    // The broom marker takes the number's place where a drive is planned.
    filter: ['all', isCentre, ['>', ['get', 'people'], 0], ['!', ['get', 'hasDrive']]],
    layout: { 'text-field': ['to-string', ['get', 'people']], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12.4, 11, 15, 22], 'text-allow-overlap': true },
    paint: { 'text-color': color.ink },
  });
}

export type LngLat = [lng: number, lat: number];

type Props = {
  spots: Spot[];
  selected: string | null;
  onSelect: (cell: string | null) => void;
  /** While true the map shows a pin to place, and taps move it instead of opening hexagons. */
  placing: boolean;
  pin: LngLat | null;
  onPin: (at: LngLat, byHand: boolean) => void;
};

// The sheet covers the lower half on a phone, so whatever matters sits above the middle.
const sheetOffset = (): [number, number] => [0, window.innerWidth < 768 ? -150 : 0];

export function TrashMap({ spots, selected, onSelect, placing, pin, onPin }: Props) {
  const pinMarker = useRef<Marker | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let instance: MapLibre;
    try {
      instance = new MapLibre({ container: container.current!, ...START, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
    } catch {
      setProblem('This browser can’t draw the map. Try a recent version of Chrome, Safari or Firefox.');
      return;
    }
    instance.touchZoomRotate.disableRotation();
    instance.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'bottom-right');
    // Errors after the first load are single missing tiles, which the map copes with.
    const onError = () => setProblem('The map didn’t load. Check your connection, then reload the page.');
    instance.on('error', onError);
    instance.on('load', () => {
      instance.off('error', onError);
      addSpotLayers(instance);
      const hideMarkersFarOut = () => instance.getContainer().classList.toggle('far-out', instance.getZoom() < 11);
      instance.on('zoom', hideMarkersFarOut);
      setProblem(null);
      setMap(instance);
    });
    instance.setStyle(STYLE_URL, { transformStyle: (_, next) => repaint(next) });
    return () => instance.remove();
  }, []);

  useEffect(() => {
    if (!map || placing) return;
    const onClick = (event: { point: { x: number; y: number } }) => {
      const [hit] = map.queryRenderedFeatures([event.point.x, event.point.y], { layers: ['spot-fill', 'spot-dot'] });
      onSelect(hit ? String(hit.properties.cell) : null);
    };
    map.on('click', onClick);
    return () => void map.off('click', onClick);
  }, [map, placing, onSelect]);

  useEffect(() => {
    if (!map || !placing) return;
    const { clientWidth, clientHeight } = map.getContainer();
    const marker = new Marker({ draggable: true, color: color.blue, scale: 1.4 })
      .setLngLat(map.unproject([clientWidth / 2, clientHeight / 2 + sheetOffset()[1]]))
      .addTo(map);
    const tell = (byHand: boolean) => {
      const { lng, lat } = marker.getLngLat().wrap();
      onPin([lng, lat], byHand);
    };
    const onClick = (event: { lngLat: { lng: number; lat: number }; originalEvent: MouseEvent }) => {
      // A tap on the pin itself is not a request to move it.
      if (marker.getElement().contains(event.originalEvent.target as Node)) return;
      marker.setLngLat(event.lngLat);
      tell(true);
    };
    marker.on('dragend', () => tell(true));
    map.on('click', onClick);
    pinMarker.current = marker;
    tell(false);
    return () => {
      map.off('click', onClick);
      marker.remove();
      pinMarker.current = null;
    };
  }, [map, placing, onPin]);

  useEffect(() => {
    const marker = pinMarker.current;
    if (!map || !marker || !pin) return;
    // Already there when the person moved it. Otherwise their location just came in, so go to it.
    const at = marker.getLngLat().wrap();
    if (at.lng === pin[0] && at.lat === pin[1]) return;
    marker.setLngLat(pin);
    map.easeTo({ center: pin, zoom: Math.max(map.getZoom(), 16), offset: sheetOffset() });
  }, [map, pin]);

  useEffect(() => {
    if (!map) return;
    map.getSource<GeoJSONSource>('spots')!.setData(toGeoJSON(spots));
  }, [map, spots]);

  // A string, so the brooms are only rebuilt when a drive appears or goes.
  const driveCells = spots.flatMap((spot) => (spot.drive ? spot.cell : [])).join();
  useEffect(() => {
    if (!map || !driveCells) return;
    const markers = driveCells.split(',').map((cell) => {
      const element = document.createElement('button');
      element.className = 'drive-marker';
      element.textContent = '🧹';
      element.setAttribute('aria-label', 'Cleanup drive here');
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelect(cell);
      });
      return new Marker({ element }).setLngLat(centerOf(cell)).addTo(map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, driveCells, onSelect]);

  useEffect(() => {
    if (!map) return;
    map.setFilter('spot-selected', selected ? ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'cell'], selected]] : false);
    if (selected) map.easeTo({ center: centerOf(selected), zoom: Math.max(map.getZoom(), 13.6), offset: sheetOffset() });
  }, [map, selected]);

  return (
    <div className={placing ? 'trash-map placing' : 'trash-map'}>
      <div ref={container} className="trash-map-canvas" />
      {problem && <p role="alert" className="trash-map-problem">{problem}</p>}
    </div>
  );
}
