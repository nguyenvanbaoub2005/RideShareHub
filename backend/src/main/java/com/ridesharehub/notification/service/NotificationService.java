package com.ridesharehub.notification.service;

import com.ridesharehub.auth.entity.User;
import com.ridesharehub.notification.dto.NotificationListResponse;
import com.ridesharehub.notification.dto.NotificationResponse;
import com.ridesharehub.notification.entity.Notification;
import com.ridesharehub.notification.enums.NotificationTarget;
import com.ridesharehub.notification.enums.NotificationType;
import com.ridesharehub.notification.repository.NotificationRepository;
import com.ridesharehub.security.AuthPrincipal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * ADD-04: Notification center service (list, unread badge count, mark read, mark all read, and
 * event publishing helpers for booking/trip lifecycle events).
 */
@Service
@Transactional
public class NotificationService {

    private final NotificationRepository notificationRepository;

    public NotificationService(NotificationRepository notificationRepository) {
        this.notificationRepository = notificationRepository;
    }

    /** GET /api/v1/notifications */
    @Transactional(readOnly = true)
    public NotificationListResponse listMyNotifications(boolean unreadOnly, AuthPrincipal principal) {
        requireAuthenticated(principal);
        List<Notification> entities = unreadOnly
                ? notificationRepository.findTop50ByUser_IdAndReadFalseOrderByCreatedAtDescIdDesc(principal.userId())
                : notificationRepository.findTop50ByUser_IdOrderByCreatedAtDescIdDesc(principal.userId());
        long unreadCount = notificationRepository.countByUser_IdAndReadFalse(principal.userId());
        return new NotificationListResponse(
                entities.stream().map(NotificationResponse::from).toList(),
                unreadCount);
    }

    /** GET /api/v1/notifications/unread-count */
    @Transactional(readOnly = true)
    public Map<String, Long> getUnreadCount(AuthPrincipal principal) {
        requireAuthenticated(principal);
        long count = notificationRepository.countByUser_IdAndReadFalse(principal.userId());
        return Map.of("unreadCount", count);
    }

    /** PATCH /api/v1/notifications/{notificationId}/read */
    public NotificationResponse markRead(Long notificationId, AuthPrincipal principal) {
        requireAuthenticated(principal);
        Notification notification = notificationRepository.findByIdAndUser_Id(notificationId, principal.userId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Không tìm thấy thông báo"));
        notification.markRead();
        return NotificationResponse.from(notificationRepository.save(notification));
    }

    /** PATCH /api/v1/notifications/read-all */
    public Map<String, Long> markAllRead(AuthPrincipal principal) {
        requireAuthenticated(principal);
        int updated = notificationRepository.markAllAsReadByUserId(principal.userId(), Instant.now());
        return Map.of("markedCount", (long) updated, "unreadCount", 0L);
    }

    /**
     * Persists a notification for a target user in response to a booking or trip event.
     */
    public void notifyUser(
            User user,
            NotificationType type,
            String title,
            String body,
            Long tripId,
            Long bookingId,
            NotificationTarget targetView) {
        if (user == null || title == null || title.isBlank() || body == null || body.isBlank()) {
            return;
        }
        Notification notification = new Notification(
                user,
                type,
                truncate(title.strip(), 200),
                truncate(body.strip(), 600),
                tripId,
                bookingId,
                targetView);
        notificationRepository.save(notification);
    }

    private static void requireAuthenticated(AuthPrincipal principal) {
        if (principal == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthenticated");
        }
    }

    private static String truncate(String value, int maxLen) {
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
