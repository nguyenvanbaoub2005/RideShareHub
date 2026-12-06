/**
 * ADD-04: Passenger Notification Center Screen — Figma PA-14
 * - Displays user's trip & booking notifications with All / Unread filter chips
 * - Instant mark-as-read & mark-all-read synced with backend & tab bar unread badge
 * - Deep-links directly to Booking Detail (PA-12), Live Tracking (PA-13), or Rating (PA-15)
 * Route: /(passenger)/notifications
 */

import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ApiError,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRecord,
  type NotificationType,
} from '../../src/api/client';
import {
  BellGlyph,
  BusGlyph,
  CheckGlyph,
  InfoGlyph,
  PassengerTabBar,
  PinGlyph,
  StarGlyph,
} from '../../src/components/UI';
import { useAuth } from '../../src/session/AuthContext';
import { CARD_SHADOW, COLORS } from '../../src/theme/tokens';

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getNotificationStyle(type: NotificationType): {
  bg: string;
  color: string;
  tag: string;
} {
  switch (type) {
    case 'BOOKING_CONFIRMED':
    case 'TRIP_COMPLETED':
    case 'PASSENGER_PICKED_UP':
      return { bg: '#ECFDF5', color: COLORS.emerald, tag: 'Chuyến đi' };
    case 'TRIP_STARTED':
    case 'DRIVER_ACCEPTED':
      return { bg: '#EEF2FF', color: COLORS.primary, tag: 'Vận hành' };
    case 'DRIVER_ARRIVED':
      return { bg: '#F0FDFA', color: COLORS.tealDark, tag: 'Điểm đón' };
    case 'RATING_REMINDER':
      return { bg: '#FFFBEB', color: COLORS.warning, tag: 'Đánh giá' };
    case 'BOOKING_CANCELLED':
    case 'TRIP_CANCELLED':
    case 'BOOKING_NO_SHOW':
      return { bg: '#FEF2F2', color: COLORS.danger, tag: 'Cập nhật vé' };
    default:
      return { bg: COLORS.slate100, color: COLORS.slate600, tag: 'Hệ thống' };
  }
}

function NotificationIcon({ type, color }: { type: NotificationType; color: string }) {
  switch (type) {
    case 'BOOKING_CONFIRMED':
    case 'TRIP_COMPLETED':
    case 'PASSENGER_PICKED_UP':
      return <CheckGlyph size={18} color={color} />;
    case 'TRIP_STARTED':
    case 'DRIVER_ACCEPTED':
      return <BusGlyph size={18} color={color} />;
    case 'DRIVER_ARRIVED':
      return <PinGlyph size={18} color={color} />;
    case 'RATING_REMINDER':
      return <StarGlyph size={18} color={color} filled />;
    case 'BOOKING_CANCELLED':
    case 'TRIP_CANCELLED':
    case 'BOOKING_NO_SHOW':
      return <InfoGlyph size={18} color={color} />;
    default:
      return <BellGlyph size={18} color={color} />;
  }
}

export default function PassengerNotificationsScreen() {
  const router = useRouter();
  const { session } = useAuth();

  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadNotifications = useCallback(
    async (isRefresh = false) => {
      if (!session?.accessToken) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const resp = await getMyNotifications(session.accessToken, false);
        setItems(resp.items);
        setUnreadCount(resp.unreadCount);
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof ApiError ? err.message : 'Không thể tải danh sách thông báo lúc này.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session?.accessToken],
  );

  useFocusEffect(
    useCallback(() => {
      void loadNotifications(false);
    }, [loadNotifications]),
  );

  const filteredItems = useMemo(
    () => (onlyUnread ? items.filter(n => !n.read) : items),
    [items, onlyUnread],
  );

  async function handleMarkAllRead() {
    if (!session?.accessToken || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(session.accessToken);
      const nowIso = new Date().toISOString();
      setItems(prev => prev.map(n => (n.read ? n : { ...n, read: true, readAt: nowIso })));
      setUnreadCount(0);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Không thể đánh dấu đã đọc tất cả thông báo.',
      );
    } finally {
      setMarkingAll(false);
    }
  }

  function handleOpenNotification(item: NotificationRecord) {
    if (!item.read && session?.accessToken) {
      const nowIso = new Date().toISOString();
      setItems(prev =>
        prev.map(n => (n.id === item.id ? { ...n, read: true, readAt: nowIso } : n)),
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
      void markNotificationRead(session.accessToken, item.id).catch(() => {
        // Keep optimistic state; next focus refresh will resync if needed
      });
    }

    if (item.targetView === 'TRACKING' && item.tripId != null) {
      router.push({
        pathname: '/(passenger)/tracking/[tripId]',
        params: {
          tripId: String(item.tripId),
          ...(item.bookingId != null ? { bookingId: String(item.bookingId) } : {}),
        },
      } as never);
      return;
    }

    if (item.bookingId != null) {
      router.push({
        pathname: '/(passenger)/bookings',
        params: {
          bookingId: String(item.bookingId),
          ...(item.targetView === 'RATING' ? { openRating: '1' } : {}),
        },
      } as never);
      return;
    }

    router.replace('/(passenger)/bookings' as never);
  }

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Header matching Figma PA-14 */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.headerTitle}>Thông báo</Text>
          {unreadCount > 0 ? (
            <Pressable
              onPress={() => void handleMarkAllRead()}
              disabled={markingAll}
              accessibilityRole="button"
              accessibilityLabel="Đánh dấu tất cả thông báo đã đọc"
            >
              <Text style={[styles.markAllText, markingAll && { opacity: 0.5 }]}>
                {markingAll ? 'Đang cập nhật...' : 'Đánh dấu đã đọc'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          <Pressable
            style={[styles.filterPill, !onlyUnread && styles.filterPillActive]}
            onPress={() => setOnlyUnread(false)}
            accessibilityRole="button"
          >
            <Text style={[styles.filterText, !onlyUnread && styles.filterTextActive]}>
              Tất cả ({items.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.filterPill, onlyUnread && styles.filterPillActive]}
            onPress={() => setOnlyUnread(true)}
            accessibilityRole="button"
          >
            <Text style={[styles.filterText, onlyUnread && styles.filterTextActive]}>
              Chưa đọc ({unreadCount})
            </Text>
          </Pressable>
        </View>
      </View>

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {loading && items.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={COLORS.primary} size="large" />
          <Text style={styles.loadingText}>Đang tải thông báo...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={
            filteredItems.length === 0 ? styles.emptyListContent : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadNotifications(true)}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <BellGlyph size={28} color={COLORS.primary} />
              </View>
              <Text style={styles.emptyTitle}>
                {onlyUnread ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
              </Text>
              <Text style={styles.emptyBody}>
                {onlyUnread
                  ? 'Bạn đã xem hết tất cả thông báo mới nhất.'
                  : 'Mọi cập nhật về đặt chỗ, tài xế nhận chuyến, xe đến điểm đón và nhắc đánh giá sẽ xuất hiện tại đây.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const visual = getNotificationStyle(item.type);
            const isUnread = !item.read;
            return (
              <Pressable
                style={({ pressed }) => [
                  styles.notifCard,
                  isUnread && styles.notifCardUnread,
                  pressed && { opacity: 0.92 },
                ]}
                onPress={() => handleOpenNotification(item)}
                accessibilityRole="button"
              >
                <View style={[styles.iconBadge, { backgroundColor: visual.bg }]}>
                  <NotificationIcon type={item.type} color={visual.color} />
                </View>

                <View style={styles.notifBodyCol}>
                  <View style={styles.notifTitleRow}>
                    <Text style={[styles.notifTitle, isUnread && styles.notifTitleUnread]}>
                      {item.title}
                    </Text>
                    {isUnread ? <View style={styles.unreadDot} /> : null}
                  </View>

                  <Text style={styles.notifDesc}>{item.body}</Text>

                  <View style={styles.notifFooterRow}>
                    <View style={[styles.typeTag, { backgroundColor: visual.bg }]}>
                      <Text style={[styles.typeTagText, { color: visual.color }]}>
                        {visual.tag}
                      </Text>
                    </View>
                    <Text style={styles.notifTime}>{formatRelativeTime(item.createdAt)}</Text>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <PassengerTabBar active="notifications" unreadCountOverride={unreadCount} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.canvas },
  header: {
    backgroundColor: COLORS.surface,
    paddingTop: 56,
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#edf1f7',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.navy,
    letterSpacing: -0.4,
  },
  markAllText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    paddingBottom: 3,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    backgroundColor: COLORS.surface,
  },
  filterPillActive: {
    backgroundColor: COLORS.navy,
    borderColor: COLORS.navy,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.slate600,
  },
  filterTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.slate500,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    gap: 10,
    paddingBottom: 24,
  },
  emptyListContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eaedf3',
    ...CARD_SHADOW,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.navy,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 13,
    color: COLORS.slate500,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
  },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#eaedf3',
    ...CARD_SHADOW,
  },
  notifCardUnread: {
    backgroundColor: '#F5F7FF',
    borderColor: '#C7D2FE',
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  notifBodyCol: {
    flex: 1,
  },
  notifTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  notifTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.navy,
  },
  notifTitleUnread: {
    fontWeight: '800',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  notifDesc: {
    fontSize: 13,
    color: COLORS.slate600,
    lineHeight: 18,
    marginTop: 4,
  },
  notifFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  typeTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  typeTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  notifTime: {
    fontSize: 11,
    color: COLORS.slate400,
    fontWeight: '600',
  },
});
