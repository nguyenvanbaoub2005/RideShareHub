package com.ridesharehub.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.ridesharehub.auth.entity.User;
import com.ridesharehub.auth.enums.UserRole;
import com.ridesharehub.notification.dto.NotificationListResponse;
import com.ridesharehub.notification.dto.NotificationResponse;
import com.ridesharehub.notification.entity.Notification;
import com.ridesharehub.notification.enums.NotificationTarget;
import com.ridesharehub.notification.enums.NotificationType;
import com.ridesharehub.notification.repository.NotificationRepository;
import com.ridesharehub.notification.service.NotificationService;
import com.ridesharehub.security.AuthPrincipal;
import java.lang.reflect.Field;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock NotificationRepository notificationRepository;

    private NotificationService service;
    private User passenger;
    private static final AuthPrincipal PASSENGER_PRINCIPAL =
            new AuthPrincipal(101L, "passenger@example.com", UserRole.PASSENGER);
    private static final AuthPrincipal OTHER_USER_PRINCIPAL =
            new AuthPrincipal(202L, "other@example.com", UserRole.PASSENGER);

    @BeforeEach
    void setUp() throws Exception {
        service = new NotificationService(notificationRepository);
        passenger = new User("passenger@example.com", "hash", "Hành Khách A", UserRole.PASSENGER);
        setId(passenger, 101L);
    }

    @Test
    void listMyNotifications_returnsItemsAndUnreadCount() throws Exception {
        Notification n1 = new Notification(
                passenger,
                NotificationType.BOOKING_CONFIRMED,
                "Đặt chỗ thành công",
                "Mã vé BK-123456 đã được xác nhận.",
                500L,
                800L,
                NotificationTarget.BOOKING_DETAIL);
        setId(n1, 1L);

        when(notificationRepository.findTop50ByUser_IdOrderByCreatedAtDescIdDesc(101L))
                .thenReturn(List.of(n1));
        when(notificationRepository.countByUser_IdAndReadFalse(101L)).thenReturn(1L);

        NotificationListResponse resp = service.listMyNotifications(false, PASSENGER_PRINCIPAL);

        assertThat(resp.items()).hasSize(1);
        assertThat(resp.unreadCount()).isEqualTo(1L);
        assertThat(resp.items().get(0).title()).isEqualTo("Đặt chỗ thành công");
        assertThat(resp.items().get(0).tripId()).isEqualTo(500L);
        assertThat(resp.items().get(0).bookingId()).isEqualTo(800L);
        assertThat(resp.items().get(0).targetView()).isEqualTo(NotificationTarget.BOOKING_DETAIL);
        assertThat(resp.items().get(0).read()).isFalse();
    }

    @Test
    void markRead_updatesOwnNotificationAndRejectsOtherUsers() throws Exception {
        Notification n1 = new Notification(
                passenger,
                NotificationType.TRIP_STARTED,
                "Chuyến xe đã xuất phát",
                "Tài xế đã bắt đầu hành trình Đà Nẵng → Huế.",
                500L,
                800L,
                NotificationTarget.TRACKING);
        setId(n1, 10L);

        when(notificationRepository.findByIdAndUser_Id(10L, 101L)).thenReturn(Optional.of(n1));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));

        NotificationResponse readResp = service.markRead(10L, PASSENGER_PRINCIPAL);
        assertThat(readResp.read()).isTrue();
        assertThat(readResp.readAt()).isNotNull();

        // Another user cannot read or mutate passenger's notification
        when(notificationRepository.findByIdAndUser_Id(10L, 202L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.markRead(10L, OTHER_USER_PRINCIPAL))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    void markAllRead_marksOnlyAuthenticatedUserNotifications() {
        when(notificationRepository.markAllAsReadByUserId(eq(101L), any(Instant.class))).thenReturn(3);

        Map<String, Long> result = service.markAllRead(PASSENGER_PRINCIPAL);

        assertThat(result.get("markedCount")).isEqualTo(3L);
        assertThat(result.get("unreadCount")).isEqualTo(0L);
        verify(notificationRepository).markAllAsReadByUserId(eq(101L), any(Instant.class));
    }

    @Test
    void notifyUser_persistsNotificationWithDeepLinkMetadata() {
        when(notificationRepository.save(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));

        service.notifyUser(
                passenger,
                NotificationType.DRIVER_ARRIVED,
                "Tài xế đã đến điểm đón",
                "Xe 43A-888.88 đã có mặt tại 24 Lê Duẩn.",
                500L,
                800L,
                NotificationTarget.TRACKING);

        verify(notificationRepository).save(any(Notification.class));
    }

    private static void setId(Object entity, Long id) throws Exception {
        Field f = entity.getClass().getDeclaredField("id");
        f.setAccessible(true);
        f.set(entity, id);
    }
}
