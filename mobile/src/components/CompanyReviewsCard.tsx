/**
 * ADD-05: Company Passenger Reviews Section on Trip Detail Screen (Figma PA-07)
 * - Fetches `GET /api/v1/companies/{companyId}/ratings`
 * - Renders average rating, 5-star distribution bars, sub-score averages (Trip / Driver / Company),
 *   and recent passenger comments with "Xem thêm / Thu gọn" toggle and friendly empty state.
 */

import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getCompanyRatings, type RatingRecord } from '../api/client';
import { useAuth } from '../session/AuthContext';
import { COLORS } from '../theme/tokens';
import { Card, SectionHeading, StarGlyph } from './UI';

interface CompanyReviewsCardProps {
  companyId?: number | null;
  companyName: string;
  fallbackRating?: number;
  fallbackCount?: number;
}

function formatReviewDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function getAvatarInitial(name: string): string {
  const clean = name?.trim();
  if (!clean) return 'K';
  const parts = clean.split(/\s+/).filter(p => !p.includes('*'));
  const target = parts[parts.length - 1] || clean;
  return target.charAt(0).toUpperCase();
}

export function CompanyReviewsCard({
  companyId,
  companyName,
  fallbackRating,
  fallbackCount,
}: CompanyReviewsCardProps) {
  const { session } = useAuth();
  const [ratings, setRatings] = useState<RatingRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!session?.accessToken || companyId == null) {
      setRatings([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    void getCompanyRatings(session.accessToken, companyId)
      .then(list => {
        if (!cancelled) {
          setRatings(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session?.accessToken, companyId]);

  const stats = useMemo(() => {
    const total = ratings.length;
    if (total === 0) {
      return {
        total: fallbackCount ?? 0,
        avgOverall: fallbackRating ?? 0,
        avgTrip: 0,
        avgDriver: 0,
        avgCompany: 0,
        countsByStar: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>,
      };
    }

    const countsByStar: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sumOverall = 0;
    let sumTrip = 0;
    let sumDriver = 0;
    let sumCompany = 0;

    for (const r of ratings) {
      const star = Math.min(5, Math.max(1, Math.round(r.score)));
      countsByStar[star] = (countsByStar[star] ?? 0) + 1;
      sumOverall += r.score;
      sumTrip += r.tripScore ?? r.score;
      sumDriver += r.driverScore ?? r.score;
      sumCompany += r.companyScore ?? r.score;
    }

    return {
      total,
      avgOverall: sumOverall / total,
      avgTrip: sumTrip / total,
      avgDriver: sumDriver / total,
      avgCompany: sumCompany / total,
      countsByStar,
    };
  }, [ratings, fallbackRating, fallbackCount]);

  const visibleReviews = expanded ? ratings : ratings.slice(0, 3);

  return (
    <Card>
      <View style={styles.headingRow}>
        <SectionHeading>Đánh giá từ hành khách</SectionHeading>
        {ratings.length > 0 ? (
          <Text style={styles.totalCountPill}>{ratings.length} nhận xét</Text>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.primary} size="small" />
          <Text style={styles.loadingText}>Đang tải đánh giá của {companyName}...</Text>
        </View>
      ) : ratings.length === 0 ? (
        <View style={styles.emptyBox}>
          <View style={styles.emptyStarCircle}>
            <StarGlyph size={22} color="#F59E0B" filled />
          </View>
          <Text style={styles.emptyTitle}>Chưa có đánh giá chi tiết</Text>
          <Text style={styles.emptySub}>
            {loadFailed
              ? 'Không thể tải danh sách nhận xét lúc này. Vui lòng thử lại sau.'
              : `${companyName} chưa có nhận xét nào từ hành khách đã hoàn thành chuyến đi.`}
          </Text>
        </View>
      ) : (
        <>
          {/* Aggregate Score + 5..1 Star Distribution */}
          <View style={styles.summaryBox}>
            <View style={styles.scoreLeftCol}>
              <Text style={styles.bigScore}>{stats.avgOverall.toFixed(1)}</Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map(n => (
                  <StarGlyph
                    key={n}
                    size={13}
                    color="#F59E0B"
                    filled={n <= Math.round(stats.avgOverall)}
                  />
                ))}
              </View>
              <Text style={styles.scoreCountSub}>{stats.total} lượt đánh giá</Text>
            </View>

            <View style={styles.distRightCol}>
              {[5, 4, 3, 2, 1].map(star => {
                const count = stats.countsByStar[star] ?? 0;
                const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
                return (
                  <View key={star} style={styles.distRow}>
                    <Text style={styles.distStarLabel}>{star} ★</Text>
                    <View style={styles.distBarTrack}>
                      <View style={[styles.distBarFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.distCountText}>{count}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Sub-score Averages */}
          <View style={styles.subScoreRow}>
            <View style={styles.subScoreChip}>
              <Text style={styles.subScoreLabel}>Chuyến đi</Text>
              <Text style={styles.subScoreValue}>★ {stats.avgTrip.toFixed(1)}</Text>
            </View>
            <View style={styles.subScoreChip}>
              <Text style={styles.subScoreLabel}>Tài xế</Text>
              <Text style={styles.subScoreValue}>★ {stats.avgDriver.toFixed(1)}</Text>
            </View>
            <View style={styles.subScoreChip}>
              <Text style={styles.subScoreLabel}>Nhà xe</Text>
              <Text style={styles.subScoreValue}>★ {stats.avgCompany.toFixed(1)}</Text>
            </View>
          </View>

          {/* Review Items */}
          <View style={styles.reviewList}>
            {visibleReviews.map((review, idx) => (
              <View
                key={review.id}
                style={[styles.reviewItem, idx === 0 && { borderTopWidth: 0, paddingTop: 4 }]}
              >
                <View style={styles.reviewHeader}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarText}>
                      {getAvatarInitial(review.passengerName)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameDateRow}>
                      <Text style={styles.reviewerName} numberOfLines={1}>
                        {review.passengerName}
                      </Text>
                      <Text style={styles.reviewDate}>
                        {formatReviewDate(review.createdAt)}
                      </Text>
                    </View>
                    <View style={styles.reviewMetaRow}>
                      <View style={styles.starsRow}>
                        {[1, 2, 3, 4, 5].map(n => (
                          <StarGlyph
                            key={n}
                            size={12}
                            color="#F59E0B"
                            filled={n <= review.score}
                          />
                        ))}
                      </View>
                      <Text style={styles.routeMetaText} numberOfLines={1}>
                        · {review.routeName}
                      </Text>
                    </View>
                  </View>
                </View>

                {review.comment ? (
                  <Text style={styles.commentBody}>{review.comment}</Text>
                ) : (
                  <Text style={styles.commentPlaceholder}>
                    Hành khách đánh giá {review.score} sao (không kèm lời nhận xét).
                  </Text>
                )}

                <Text style={styles.subScoreInline}>
                  Chuyến đi {review.tripScore}★ · Tài xế {review.driverName} ({review.driverScore}★) · Nhà xe {review.companyScore}★
                </Text>
              </View>
            ))}
          </View>

          {ratings.length > 3 ? (
            <Pressable
              style={styles.toggleMoreBtn}
              onPress={() => setExpanded(v => !v)}
              accessibilityRole="button"
            >
              <Text style={styles.toggleMoreText}>
                {expanded
                  ? 'Thu gọn danh sách đánh giá ▴'
                  : `Xem tất cả ${ratings.length} đánh giá ▾`}
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalCountPill: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 10,
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  loadingText: {
    fontSize: 13,
    color: COLORS.slate500,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 10,
    backgroundColor: COLORS.slate50,
    borderRadius: 14,
  },
  emptyStarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.navy,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.slate500,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 4,
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: COLORS.slate50,
    borderRadius: 14,
    padding: 12,
  },
  scoreLeftCol: {
    alignItems: 'center',
    minWidth: 84,
  },
  bigScore: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.navy,
    lineHeight: 34,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 3,
  },
  scoreCountSub: {
    fontSize: 11,
    color: COLORS.slate500,
    marginTop: 4,
    fontWeight: '600',
  },
  distRightCol: {
    flex: 1,
    gap: 4,
  },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  distStarLabel: {
    width: 26,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.slate600,
  },
  distBarTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.slate200,
    overflow: 'hidden',
  },
  distBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#F59E0B',
  },
  distCountText: {
    width: 20,
    fontSize: 11,
    color: COLORS.slate500,
    textAlign: 'right',
    fontWeight: '600',
  },
  subScoreRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  subScoreChip: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  subScoreLabel: {
    fontSize: 11,
    color: COLORS.slate500,
    fontWeight: '600',
  },
  subScoreValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.navy,
    marginTop: 2,
  },
  reviewList: {
    marginTop: 12,
  },
  reviewItem: {
    borderTopWidth: 1,
    borderTopColor: '#EDF1F7',
    paddingVertical: 12,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  nameDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewerName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.navy,
  },
  reviewDate: {
    fontSize: 11,
    color: COLORS.slate400,
    fontWeight: '600',
  },
  reviewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  routeMetaText: {
    flex: 1,
    fontSize: 11,
    color: COLORS.slate500,
  },
  commentBody: {
    fontSize: 13,
    color: COLORS.slate700,
    lineHeight: 19,
    marginTop: 8,
  },
  commentPlaceholder: {
    fontSize: 12,
    fontStyle: 'italic',
    color: COLORS.slate400,
    marginTop: 8,
  },
  subScoreInline: {
    fontSize: 11,
    color: COLORS.slate500,
    marginTop: 6,
    fontWeight: '500',
  },
  toggleMoreBtn: {
    marginTop: 4,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
  },
  toggleMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
