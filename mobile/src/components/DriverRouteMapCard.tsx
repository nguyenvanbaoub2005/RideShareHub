/**
 * ADD-02 (Figma DR-06 & DR-07): Driver Optimized Route Map & External Turn-by-Turn Navigation
 * - Interactive MapView displaying ordered PICKUP/DROPOFF stop markers, planned & active polylines,
 *   and current vehicle GPS position without UI lag.
 * - Platform-aware external turn-by-turn navigation launcher (Google Maps / Apple Maps) with
 *   graceful text-address fallback when coordinates are missing.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import type { TripStopRecord } from '../api/client';
import { BusGlyph, PinGlyph } from './UI';
import { CARD_SHADOW, COLORS } from '../theme/tokens';

export interface NavigationTarget {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  label?: string;
}

const REGION_COORDS: Record<string, { lat: number; lng: number }> = {
  'Đà Nẵng': { lat: 16.0544, lng: 108.2022 },
  'Huế': { lat: 16.4637, lng: 107.5909 },
  'Hội An': { lat: 15.8801, lng: 108.338 },
  'Tam Kỳ': { lat: 15.5736, lng: 108.474 },
  'Quảng Nam': { lat: 15.5736, lng: 108.474 },
  'Quảng Ngãi': { lat: 15.1214, lng: 108.8044 },
};

function guessCoords(text: string | undefined, fallback: { lat: number; lng: number }) {
  if (!text) return fallback;
  const lower = text.toLowerCase();
  for (const [key, val] of Object.entries(REGION_COORDS)) {
    if (lower.includes(key.toLowerCase())) {
      return val;
    }
  }
  return fallback;
}

/**
 * Opens turn-by-turn navigation in Google Maps or Apple Maps for a stop.
 * Uses GPS coordinates when available, falling back to text address search.
 */
export async function openExternalDirections(target: NavigationTarget): Promise<void> {
  const hasCoords =
    target.latitude != null &&
    target.longitude != null &&
    Number.isFinite(Number(target.latitude)) &&
    Number.isFinite(Number(target.longitude));

  const trimmedAddress = target.address?.trim() ?? '';
  if (!hasCoords && !trimmedAddress) {
    Alert.alert('Thiếu địa chỉ chỉ đường', 'Điểm dừng này chưa có tọa độ hoặc địa chỉ hợp lệ.');
    return;
  }

  const lat = hasCoords ? Number(target.latitude) : null;
  const lng = hasCoords ? Number(target.longitude) : null;
  const destinationParam = hasCoords
    ? `${lat},${lng}`
    : encodeURIComponent(trimmedAddress);

  const webGoogleUrl = `https://www.google.com/maps/dir/?api=1&destination=${destinationParam}&travelmode=driving`;

  const candidateUrls: string[] = [];
  if (Platform.OS === 'ios') {
    if (hasCoords) {
      candidateUrls.push(`comgooglemaps://?daddr=${lat},${lng}&directionsmode=driving`);
      candidateUrls.push(`maps://?daddr=${lat},${lng}&dirflg=d`);
    } else {
      const encoded = encodeURIComponent(trimmedAddress);
      candidateUrls.push(`comgooglemaps://?daddr=${encoded}&directionsmode=driving`);
      candidateUrls.push(`maps://?daddr=${encoded}&dirflg=d`);
    }
    candidateUrls.push(webGoogleUrl);
  } else if (Platform.OS === 'android') {
    if (hasCoords) {
      candidateUrls.push(`google.navigation:q=${lat},${lng}&mode=d`);
      candidateUrls.push(`geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(trimmedAddress || target.label || 'Điểm dừng')})`);
    } else {
      candidateUrls.push(`google.navigation:q=${encodeURIComponent(trimmedAddress)}&mode=d`);
    }
    candidateUrls.push(webGoogleUrl);
  } else {
    candidateUrls.push(webGoogleUrl);
  }

  for (const url of candidateUrls) {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // Try next fallback URL
    }
  }

  try {
    await Linking.openURL(webGoogleUrl);
  } catch {
    Alert.alert(
      'Không mở được bản đồ',
      'Thiết bị không hỗ trợ mở ứng dụng bản đồ chỉ đường. Vui lòng kiểm tra Google Maps hoặc Apple Maps.',
    );
  }
}

interface DriverRouteMapCardProps {
  origin: string;
  destination: string;
  tripStatus: string;
  stops: TripStopRecord[];
  currentLocation?: { lat: number; lng: number } | null;
}

type LatLng = { latitude: number; longitude: number };

interface ResolvedStopPoint {
  stop: TripStopRecord;
  orderNumber: number;
  latitude: number;
  longitude: number;
  isEstimatedCoord: boolean;
}

export function DriverRouteMapCard({
  origin,
  destination,
  tripStatus,
  stops,
  currentLocation,
}: DriverRouteMapCardProps) {
  const mapRef = useRef<MapView | null>(null);
  const lastFitKeyRef = useRef<string>('');

  const nextStop = useMemo(
    () => stops.find(s => s.status !== 'COMPLETED' && s.status !== 'SKIPPED') ?? null,
    [stops],
  );

  const mapData = useMemo(() => {
    const startFallback = guessCoords(origin, { lat: 16.0544, lng: 108.2022 });
    const endFallback = guessCoords(destination, { lat: 16.4637, lng: 107.5909 });

    const resolvedStops: ResolvedStopPoint[] = stops.map((stop, idx) => {
      if (stop.latitude != null && stop.longitude != null) {
        return {
          stop,
          orderNumber: idx + 1,
          latitude: Number(stop.latitude),
          longitude: Number(stop.longitude),
          isEstimatedCoord: false,
        };
      }
      const ratio = (idx + 1) / (stops.length + 1);
      return {
        stop,
        orderNumber: idx + 1,
        latitude: startFallback.lat + (endFallback.lat - startFallback.lat) * ratio,
        longitude: startFallback.lng + (endFallback.lng - startFallback.lng) * ratio,
        isEstimatedCoord: true,
      };
    });

    const plannedPolyline: LatLng[] =
      resolvedStops.length >= 2
        ? resolvedStops.map(p => ({ latitude: p.latitude, longitude: p.longitude }))
        : resolvedStops.length === 1
          ? [
              { latitude: startFallback.lat, longitude: startFallback.lng },
              { latitude: resolvedStops[0].latitude, longitude: resolvedStops[0].longitude },
              { latitude: endFallback.lat, longitude: endFallback.lng },
            ]
          : [
              { latitude: startFallback.lat, longitude: startFallback.lng },
              { latitude: endFallback.lat, longitude: endFallback.lng },
            ];

    const completedPoints: LatLng[] = resolvedStops
      .filter(p => p.stop.status === 'COMPLETED')
      .map(p => ({ latitude: p.latitude, longitude: p.longitude }));

    const driverCoord: LatLng | null =
      tripStatus === 'IN_PROGRESS' && currentLocation != null
        ? { latitude: currentLocation.lat, longitude: currentLocation.lng }
        : null;

    const activePolyline: LatLng[] = [];
    if (completedPoints.length > 0) {
      activePolyline.push(...completedPoints);
      if (driverCoord) {
        activePolyline.push(driverCoord);
      }
    } else if (driverCoord && plannedPolyline.length > 0) {
      activePolyline.push(plannedPolyline[0], driverCoord);
    }

    const allCoords: LatLng[] = [...plannedPolyline];
    if (driverCoord) allCoords.push(driverCoord);

    const lats = allCoords.map(c => c.latitude);
    const lngs = allCoords.map(c => c.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const initialRegion = {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(0.035, (maxLat - minLat) * 1.45),
      longitudeDelta: Math.max(0.035, (maxLng - minLng) * 1.45),
    };

    return {
      resolvedStops,
      plannedPolyline,
      activePolyline,
      driverCoord,
      allCoords,
      initialRegion,
    };
  }, [origin, destination, stops, tripStatus, currentLocation]);

  const fitRoute = useCallback(() => {
    if (!mapRef.current || mapData.allCoords.length < 2) return;
    mapRef.current.fitToCoordinates(mapData.allCoords, {
      edgePadding: { top: 44, right: 36, bottom: 40, left: 36 },
      animated: true,
    });
  }, [mapData.allCoords]);

  const fitKey = `${stops.map(s => s.id).join(',')}:${origin}:${destination}`;

  useEffect(() => {
    if (fitKey === lastFitKeyRef.current) return;
    lastFitKeyRef.current = fitKey;
    const t = setTimeout(() => {
      fitRoute();
    }, 300);
    return () => clearTimeout(t);
  }, [fitKey, fitRoute]);

  const completedCount = stops.filter(s => s.status === 'COMPLETED').length;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardSection}>
            {tripStatus === 'IN_PROGRESS'
              ? 'BẢN ĐỒ ĐIỀU HÀNH LỘ TRÌNH (DR-07)'
              : 'BẢN ĐỒ LỘ TRÌNH TỐI ƯU (DR-06)'}
          </Text>
          <Text style={styles.headerSub}>
            {stops.length > 0
              ? `${stops.length} điểm dừng · Đã hoàn tất ${completedCount}/${stops.length}`
              : `${origin} → ${destination}`}
          </Text>
        </View>
        <Pressable
          style={styles.recenterBtn}
          onPress={fitRoute}
          accessibilityRole="button"
          accessibilityLabel="Căn giữa toàn bộ lộ trình"
        >
          <Text style={styles.recenterBtnText}>⊙ Căn giữa</Text>
        </Pressable>
      </View>

      {/* Interactive Map */}
      <View style={styles.mapFrame}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={mapData.initialRegion}
          onMapReady={fitRoute}
          showsCompass={false}
          showsScale={false}
        >
          {/* Full planned route path */}
          {mapData.plannedPolyline.length >= 2 ? (
            <Polyline
              coordinates={mapData.plannedPolyline}
              strokeColor="#93C5FD"
              strokeWidth={5}
            />
          ) : null}

          {/* Completed + active progress path */}
          {mapData.activePolyline.length >= 2 ? (
            <Polyline
              coordinates={mapData.activePolyline}
              strokeColor={COLORS.primary}
              strokeWidth={5}
            />
          ) : null}

          {/* Ordered stop markers */}
          {mapData.resolvedStops.map(({ stop, orderNumber, latitude, longitude }) => {
            const isCompleted = stop.status === 'COMPLETED';
            const isSkipped = stop.status === 'SKIPPED';
            const isNext = nextStop?.id === stop.id;
            const isPickup = stop.stopType === 'PICKUP';

            const bgColor = isCompleted
              ? COLORS.emerald
              : isSkipped
                ? COLORS.slate400
                : isNext
                  ? COLORS.primary
                  : isPickup
                    ? COLORS.teal
                    : COLORS.rose;

            return (
              <Marker
                key={`driver-stop-${stop.id}-${stop.status}-${isNext ? 'next' : 'std'}`}
                coordinate={{ latitude, longitude }}
                title={`#${orderNumber} ${isPickup ? 'Đón' : 'Trả'}: ${stop.passengerName}`}
                description={stop.address}
                tracksViewChanges={false}
              >
                <View style={styles.markerWrap}>
                  <View
                    style={[
                      styles.stopPin,
                      { backgroundColor: bgColor },
                      isNext && styles.stopPinNext,
                    ]}
                  >
                    <Text style={styles.stopPinText}>
                      {isCompleted ? '✓' : String(orderNumber)}
                    </Text>
                  </View>
                </View>
              </Marker>
            );
          })}

          {/* Driver current GPS marker */}
          {mapData.driverCoord ? (
            <Marker
              key="driver-live-vehicle"
              coordinate={mapData.driverCoord}
              title="Vị trí xe hiện tại"
              description={`${origin} → ${destination}`}
              zIndex={20}
              tracksViewChanges={false}
            >
              <View style={styles.vehicleMarker}>
                <BusGlyph size={14} color="#ffffff" />
              </View>
            </Marker>
          ) : null}
        </MapView>

        {/* Legend bar overlaid at bottom-left of map */}
        <View style={styles.legendOverlay}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.teal }]} />
            <Text style={styles.legendText}>Đón</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.rose }]} />
            <Text style={styles.legendText}>Trả</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
            <Text style={styles.legendText}>Kế tiếp</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: COLORS.emerald }]} />
            <Text style={styles.legendText}>Xong</Text>
          </View>
        </View>
      </View>

      {/* Next-stop external navigation banner */}
      {nextStop ? (
        <View style={styles.nextStopBar}>
          <View style={styles.nextStopIcon}>
            <PinGlyph
              size={16}
              color={nextStop.stopType === 'PICKUP' ? COLORS.emerald : COLORS.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.nextStopTag}>
              ĐIỂM KẾ TIẾP · {nextStop.stopType === 'PICKUP' ? 'ĐÓN KHÁCH' : 'TRẢ KHÁCH'}
            </Text>
            <Text style={styles.nextStopAddr} numberOfLines={2}>
              {nextStop.address}
            </Text>
            <Text style={styles.nextStopPax} numberOfLines={1}>
              {nextStop.passengerName} · {nextStop.seatCount} ghế
            </Text>
          </View>
          <Pressable
            style={styles.navNextBtn}
            onPress={() =>
              void openExternalDirections({
                latitude: nextStop.latitude,
                longitude: nextStop.longitude,
                address: nextStop.address,
                label: `${nextStop.stopType === 'PICKUP' ? 'Đón' : 'Trả'} ${nextStop.passengerName}`,
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Mở chỉ đường tới điểm dừng kế tiếp"
          >
            <Text style={styles.navNextBtnText}>🧭 Chỉ đường</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.routeDirectBar}>
          <Text style={styles.routeDirectText} numberOfLines={1}>
            Tuyến chính: {origin} → {destination}
          </Text>
          <Pressable
            style={styles.navRouteGhostBtn}
            onPress={() =>
              void openExternalDirections({
                address: destination,
                label: destination,
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Mở chỉ đường tới điểm đích"
          >
            <Text style={styles.navRouteGhostText}>🧭 Mở bản đồ</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.slate100,
    ...CARD_SHADOW,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  cardSection: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.slate500,
    letterSpacing: 0.8,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.slate600,
    marginTop: 2,
  },
  recenterBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  recenterBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  mapFrame: {
    height: 245,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.slate200,
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  map: {
    width: '100%',
    height: '100%',
  },
  markerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  stopPin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  stopPinNext: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    borderColor: '#DBEAFE',
  },
  stopPinText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  vehicleMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.navy,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendOverlay: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.slate200,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.slate700,
  },
  nextStopBar: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.slate200,
  },
  nextStopIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextStopTag: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.4,
  },
  nextStopAddr: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.slate900,
    marginTop: 1,
  },
  nextStopPax: {
    fontSize: 11,
    color: COLORS.slate500,
    marginTop: 1,
  },
  navNextBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  navNextBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  routeDirectBar: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.slate200,
  },
  routeDirectText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.slate700,
  },
  navRouteGhostBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  navRouteGhostText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
  },
});
