/**
 * ADD-03: Real device GPS broadcaster for Driver Trip Execution using `expo-location`.
 * - Watches live device coordinates via `watchPositionAsync` while trip is IN_PROGRESS.
 * - Throttles server updates (>= 6s or >= 20m moved) to save battery and prevent spam.
 * - Detects denied permission / disabled GPS services and auto-recovers on AppState resume.
 * - Keeps an explicit optional SIMULATION mode for single-device/indoor demos.
 * - Automatically stops GPS watcher when trip leaves IN_PROGRESS (e.g. COMPLETED) or unmounts.
 */

import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { sendDriverLocation, type TripStopRecord } from '../api/client';

export type DriverGpsMode = 'REAL' | 'SIMULATION';

export type DriverGpsStatus =
  | 'IDLE'
  | 'TRACKING'
  | 'PERMISSION_DENIED'
  | 'SERVICES_DISABLED'
  | 'ERROR';

export interface DriverGpsSampleInfo {
  lat: number;
  lng: number;
  time: string;
  speedKmh: number | null;
  accuracyM: number | null;
  source: DriverGpsMode;
}

export interface UseDriverGpsTrackerParams {
  accessToken?: string | null;
  tripId: number;
  isTripInProgress: boolean;
  stops: TripStopRecord[];
  routeWaypoints: { lat: number; lng: number }[];
  onManualFeedback?: (feedback: { type: 'success' | 'error'; text: string }) => void;
}

const MIN_SEND_INTERVAL_MS = 6000;
const MIN_DISTANCE_METERS = 20;
const SIMULATION_INTERVAL_MS = 8000;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function openDeviceLocationSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    Alert.alert(
      'Mở Cài đặt vị trí',
      'Vui lòng vào Cài đặt của điện thoại để bật Dịch vụ vị trí (GPS) và cấp quyền truy cập vị trí cho RideShareHub.',
    );
  }
}

export function useDriverGpsTracker({
  accessToken,
  tripId,
  isTripInProgress,
  stops,
  routeWaypoints,
  onManualFeedback,
}: UseDriverGpsTrackerParams) {
  const [gpsMode, setGpsMode] = useState<DriverGpsMode>('REAL');
  const [autoGpsEnabled, setAutoGpsEnabled] = useState(true);
  const [gpsStatus, setGpsStatus] = useState<DriverGpsStatus>('IDLE');
  const [gpsErrorMessage, setGpsErrorMessage] = useState<string | null>(null);
  const [lastGpsInfo, setLastGpsInfo] = useState<DriverGpsSampleInfo | null>(null);
  const [sendingManual, setSendingManual] = useState(false);
  const [retryTrigger, setRetryTrigger] = useState(0);

  const gpsStepRef = useRef(0);
  const lastSentAtRef = useRef(0);
  const lastSentCoordRef = useRef<{ lat: number; lng: number } | null>(null);
  const inFlightRef = useRef(false);
  const stopsRef = useRef(stops);
  const waypointsRef = useRef(routeWaypoints);
  const feedbackRef = useRef(onManualFeedback);

  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);

  useEffect(() => {
    waypointsRef.current = routeWaypoints;
  }, [routeWaypoints]);

  useEffect(() => {
    feedbackRef.current = onManualFeedback;
  }, [onManualFeedback]);

  /**
   * Verifies device GPS service and foreground permission, requesting permission if needed.
   */
  const ensureLocationReady = useCallback(async (): Promise<
    'READY' | 'PERMISSION_DENIED' | 'SERVICES_DISABLED' | 'ERROR'
  > => {
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setGpsStatus('SERVICES_DISABLED');
        setGpsErrorMessage(
          'Dịch vụ vị trí (GPS) trên thiết bị đang tắt. Hãy bật GPS để phát vị trí thật cho hành khách.',
        );
        return 'SERVICES_DISABLED';
      }

      const currentPerm = await Location.getForegroundPermissionsAsync();
      let granted = currentPerm.status === 'granted';
      if (!granted) {
        const requested = await Location.requestForegroundPermissionsAsync();
        granted = requested.status === 'granted';
      }

      if (!granted) {
        setGpsStatus('PERMISSION_DENIED');
        setGpsErrorMessage(
          'Ứng dụng chưa được cấp quyền truy cập vị trí. Hãy mở Cài đặt để bật quyền Vị trí cho RideShareHub.',
        );
        return 'PERMISSION_DENIED';
      }

      setGpsErrorMessage(null);
      return 'READY';
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể kiểm tra quyền truy cập vị trí GPS.';
      setGpsStatus('ERROR');
      setGpsErrorMessage(msg);
      return 'ERROR';
    }
  }, []);

  const transmitCoordinate = useCallback(
    async (
      lat: number,
      lng: number,
      heading: number | null,
      speedKmh: number | null,
      accuracyM: number | null,
      source: DriverGpsMode,
      force = false,
    ): Promise<boolean> => {
      if (!accessToken || !tripId) return false;

      const now = Date.now();
      if (!force) {
        if (inFlightRef.current) return false;
        const elapsed = now - lastSentAtRef.current;
        const prev = lastSentCoordRef.current;
        const movedMeters = prev ? haversineMeters(prev.lat, prev.lng, lat, lng) : Infinity;
        if (elapsed < MIN_SEND_INTERVAL_MS && movedMeters < MIN_DISTANCE_METERS) {
          return false;
        }
      }

      inFlightRef.current = true;
      try {
        const roundedLat = Number(lat.toFixed(6));
        const roundedLng = Number(lng.toFixed(6));
        const normalizedHeading =
          heading != null && Number.isFinite(heading) && heading >= 0
            ? Number(heading.toFixed(1))
            : null;
        const normalizedSpeed =
          speedKmh != null && Number.isFinite(speedKmh) && speedKmh >= 0
            ? Number(speedKmh.toFixed(1))
            : null;

        await sendDriverLocation(accessToken, tripId, {
          latitude: roundedLat,
          longitude: roundedLng,
          heading: normalizedHeading,
          speedKmh: normalizedSpeed,
        });

        lastSentAtRef.current = Date.now();
        lastSentCoordRef.current = { lat: roundedLat, lng: roundedLng };
        setLastGpsInfo({
          lat: roundedLat,
          lng: roundedLng,
          time: new Date().toLocaleTimeString('vi-VN'),
          speedKmh: normalizedSpeed,
          accuracyM: accuracyM != null && Number.isFinite(accuracyM) ? Math.round(accuracyM) : null,
          source,
        });
        return true;
      } finally {
        inFlightRef.current = false;
      }
    },
    [accessToken, tripId],
  );

  const transmitSimulatedSample = useCallback(
    async (manual = false) => {
      const waypoints = waypointsRef.current;
      if (!accessToken || !tripId || waypoints.length === 0) return;

      const nextStop = stopsRef.current.find(
        s => s.status !== 'COMPLETED' && s.status !== 'SKIPPED',
      );
      const idx = gpsStepRef.current % waypoints.length;
      gpsStepRef.current += 1;
      let wp = waypoints[idx];
      if (
        nextStop?.status === 'ARRIVED' &&
        nextStop.latitude != null &&
        nextStop.longitude != null
      ) {
        wp = { lat: Number(nextStop.latitude), lng: Number(nextStop.longitude) };
      }

      await transmitCoordinate(
        wp.lat,
        wp.lng,
        32,
        nextStop?.status === 'ARRIVED' ? 0 : 42,
        null,
        'SIMULATION',
        true,
      );

      if (manual) {
        feedbackRef.current?.({
          type: 'success',
          text: `Đã gửi vị trí mô phỏng (${wp.lat.toFixed(4)}, ${wp.lng.toFixed(4)}) lên hệ thống Realtime.`,
        });
      }
    },
    [accessToken, tripId, transmitCoordinate],
  );

  // Main GPS watcher effect: runs ONLY while trip is IN_PROGRESS and autoGpsEnabled is true
  useEffect(() => {
    if (!isTripInProgress || !autoGpsEnabled || !accessToken || !tripId) {
      setGpsStatus('IDLE');
      return;
    }

    let cancelled = false;
    let watchSub: Location.LocationSubscription | null = null;
    let simTimer: ReturnType<typeof setInterval> | null = null;

    if (gpsMode === 'SIMULATION') {
      setGpsStatus('TRACKING');
      setGpsErrorMessage(null);
      void transmitSimulatedSample(false).catch(() => {});
      simTimer = setInterval(() => {
        void transmitSimulatedSample(false).catch(() => {});
      }, SIMULATION_INTERVAL_MS);

      return () => {
        cancelled = true;
        if (simTimer) clearInterval(simTimer);
      };
    }

    // REAL GPS mode using expo-location
    void (async () => {
      const readyState = await ensureLocationReady();
      if (cancelled || readyState !== 'READY') return;

      setGpsStatus('TRACKING');

      // Send an immediate initial fix so passengers see live location right away
      try {
        const initialPos =
          (await Location.getLastKnownPositionAsync({ maxAge: 15000 })) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (!cancelled && initialPos) {
          const speedKmh =
            initialPos.coords.speed != null && initialPos.coords.speed >= 0
              ? initialPos.coords.speed * 3.6
              : null;
          await transmitCoordinate(
            initialPos.coords.latitude,
            initialPos.coords.longitude,
            initialPos.coords.heading ?? null,
            speedKmh,
            initialPos.coords.accuracy ?? null,
            'REAL',
            true,
          );
        }
      } catch {
        // Watch subscription below will deliver coordinates once GPS locks
      }

      if (cancelled) return;

      try {
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: MIN_SEND_INTERVAL_MS,
            distanceInterval: MIN_DISTANCE_METERS,
          },
          location => {
            if (cancelled) return;
            const speedKmh =
              location.coords.speed != null && location.coords.speed >= 0
                ? location.coords.speed * 3.6
                : null;
            void transmitCoordinate(
              location.coords.latitude,
              location.coords.longitude,
              location.coords.heading ?? null,
              speedKmh,
              location.coords.accuracy ?? null,
              'REAL',
              false,
            ).catch(() => {
              // Silent retry on next GPS tick
            });
          },
        );
        if (cancelled) {
          sub.remove();
        } else {
          watchSub = sub;
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setGpsStatus('ERROR');
          setGpsErrorMessage(
            err instanceof Error
              ? err.message
              : 'Không thể khởi động theo dõi GPS trên thiết bị.',
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      if (watchSub) {
        watchSub.remove();
      }
      if (simTimer) {
        clearInterval(simTimer);
      }
    };
  }, [
    isTripInProgress,
    autoGpsEnabled,
    gpsMode,
    accessToken,
    tripId,
    retryTrigger,
    ensureLocationReady,
    transmitCoordinate,
    transmitSimulatedSample,
  ]);

  // Automatically re-check GPS when app returns from Settings
  useEffect(() => {
    if (!isTripInProgress || gpsMode !== 'REAL') return;
    if (gpsStatus !== 'PERMISSION_DENIED' && gpsStatus !== 'SERVICES_DISABLED') return;

    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        setRetryTrigger(v => v + 1);
      }
    });
    return () => sub.remove();
  }, [isTripInProgress, gpsMode, gpsStatus]);

  const sendGpsNow = useCallback(async () => {
    if (!accessToken || !tripId) return;
    setSendingManual(true);
    try {
      if (gpsMode === 'SIMULATION') {
        await transmitSimulatedSample(true);
        return;
      }

      const readyState = await ensureLocationReady();
      if (readyState !== 'READY') {
        feedbackRef.current?.({
          type: 'error',
          text:
            readyState === 'SERVICES_DISABLED'
              ? 'GPS thiết bị đang tắt. Vui lòng bật Dịch vụ vị trí trong Cài đặt.'
              : 'Chưa được cấp quyền vị trí. Vui lòng bật quyền Vị trí cho RideShareHub trong Cài đặt.',
        });
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const speedKmh =
        pos.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : null;

      await transmitCoordinate(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.heading ?? null,
        speedKmh,
        pos.coords.accuracy ?? null,
        'REAL',
        true,
      );
      setGpsStatus('TRACKING');
      feedbackRef.current?.({
        type: 'success',
        text: `Đã gửi tọa độ GPS thật (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}) lên hệ thống Realtime.`,
      });
    } catch (err: unknown) {
      feedbackRef.current?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể lấy hoặc gửi vị trí GPS thật',
      });
    } finally {
      setSendingManual(false);
    }
  }, [accessToken, tripId, gpsMode, ensureLocationReady, transmitCoordinate, transmitSimulatedSample]);

  const retryRealGps = useCallback(() => {
    setGpsMode('REAL');
    setAutoGpsEnabled(true);
    setRetryTrigger(v => v + 1);
  }, []);

  return {
    gpsMode,
    setGpsMode,
    autoGpsEnabled,
    setAutoGpsEnabled,
    gpsStatus,
    gpsErrorMessage,
    lastGpsInfo,
    sendingManual,
    ensureLocationReady,
    sendGpsNow,
    retryRealGps,
    openSettings: openDeviceLocationSettings,
  };
}
