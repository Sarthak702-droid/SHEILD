export type GeofenceConfig = {
  has_boundary: boolean;
  boundary_geojson: any;
  buffer_m: number;
  boundary_source?: string;
  boundary_updated_at?: string | null;
};

export type ClientGeofenceResult = {
  status: 'inside_site' | 'buffer_zone' | 'outside_site' | 'unconfigured';
  distance_m: number | null;
};

function validPoint(pt: unknown): pt is number[] {
  return (
    Array.isArray(pt) &&
    pt.length >= 2 &&
    typeof pt[0] === 'number' &&
    typeof pt[1] === 'number' &&
    Number.isFinite(pt[0]) &&
    Number.isFinite(pt[1]) &&
    pt[0] >= -180 &&
    pt[0] <= 180 &&
    pt[1] >= -90 &&
    pt[1] <= 90
  );
}

function validRing(ring: unknown): ring is number[][] {
  return (
    Array.isArray(ring) &&
    ring.length >= 4 &&
    ring.every(validPoint) &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  );
}

function validPoly(poly: unknown): poly is number[][][] {
  return Array.isArray(poly) && poly.length > 0 && poly.every(validRing);
}

export function isValidBoundaryGeoJson(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const geom = (obj.type === 'Feature' ? obj.geometry : obj) as Record<string, unknown> | null;
  if (!geom || typeof geom !== 'object') return false;
  if (geom.type === 'Polygon') return validPoly(geom.coordinates);
  if (geom.type === 'MultiPolygon') {
    return Array.isArray(geom.coordinates) && geom.coordinates.length > 0 && geom.coordinates.every(validPoly);
  }
  return false;
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  if (!validRing(ring)) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function onRingBoundary(lon: number, lat: number, ring: number[][]): boolean {
  return ring.slice(1).some((b,i) => {
    const a=ring[i],dx=b[0]-a[0],dy=b[1]-a[1];
    const length=Math.hypot(dx,dy);
    if (!length) return Math.hypot(lon-a[0],lat-a[1]) <= 1e-10;
    return Math.abs((lon-a[0])*dy-(lat-a[1])*dx)/length <= 1e-10 &&
      lon >= Math.min(a[0],b[0])-1e-10 && lon <= Math.max(a[0],b[0])+1e-10 &&
      lat >= Math.min(a[1],b[1])-1e-10 && lat <= Math.max(a[1],b[1])+1e-10;
  });
}

function pointInPolyRings(lon: number, lat: number, rings: number[][][]): boolean {
  if (!validPoly(rings)) return false;
  // PostGIS ST_Covers includes outer and hole edges. Match that contract offline.
  if (rings.some(ring => onRingBoundary(lon,lat,ring))) return true;
  if (!pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

function extractPolygons(raw: any): number[][][][] {
  if (!raw || typeof raw !== 'object') return [];
  const geom = raw.type === 'Feature' ? raw.geometry : raw;
  if (!geom || typeof geom !== 'object') return [];
  if (geom.type === 'Polygon' && validPoly(geom.coordinates)) return [geom.coordinates];
  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    return geom.coordinates.filter(validPoly);
  }
  return [];
}

export function pointInBoundary(lon: number, lat: number, raw: any): boolean {
  return extractPolygons(raw).some((poly) => pointInPolyRings(lon, lat, poly));
}

function distanceToSegmentMeters(lon: number, lat: number, a: number[], b: number[]): number {
  const latRad = (lat * Math.PI) / 180;
  const mPerDegLat = 111132.92;
  const mPerDegLon = 111412.84 * Math.cos(latRad);
  const px = 0, py = 0;
  const ax = (a[0] - lon) * mPerDegLon, ay = (a[1] - lat) * mPerDegLat;
  const bx = (b[0] - lon) * mPerDegLon, by = (b[1] - lat) * mPerDegLat;
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(cx - px, cy - py);
}

export function evaluateClientGeofence(
  lon: number,
  lat: number,
  geofence?: GeofenceConfig | null,
): ClientGeofenceResult {
  if (!geofence?.has_boundary || !geofence.boundary_geojson) {
    return {status: 'unconfigured', distance_m: null};
  }
  const polygons = extractPolygons(geofence.boundary_geojson);
  if (!polygons.length) return {status: 'unconfigured', distance_m: null};
  if (polygons.some((poly) => pointInPolyRings(lon, lat, poly))) {
    return {status: 'inside_site', distance_m: 0};
  }
  let minDist = Infinity;
  for (const poly of polygons) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length - 1; i++) {
        const d = distanceToSegmentMeters(lon, lat, ring[i], ring[i + 1]);
        if (d < minDist) minDist = d;
      }
    }
  }
  if (!Number.isFinite(minDist)) return {status: 'unconfigured', distance_m: null};
  const rounded = Math.round(minDist);
  const buffer = geofence.buffer_m ?? 500;
  return {
    status: minDist <= buffer ? 'buffer_zone' : 'outside_site',
    distance_m: rounded,
  };
}

export function polygonRingsForSvg(raw: any): number[][][] {
  const polys = extractPolygons(raw);
  const rings: number[][][] = [];
  for (const poly of polys) {
    for (const ring of poly) rings.push(ring);
  }
  return rings;
}

export function polygonsForSvg(raw: any): number[][][][] {
  return extractPolygons(raw);
}
