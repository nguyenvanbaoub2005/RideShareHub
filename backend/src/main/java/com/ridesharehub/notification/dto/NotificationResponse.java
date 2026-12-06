package com.ridesharehub.notification.dto;

import com.ridesharehub.notification.entity.Notification;
import com.ridesharehub.notification.enums.NotificationTarget;
import com.ridesharehub.notification.enums.NotificationType;
import java.time.Instant;

public record NotificationResponse(
        Long id,
        NotificationType type,
        String title,
        String body,
        Long tripId,
        Long bookingId,
        NotificationTarget targetView,
        boolean read,
        Instant readAt,
        Instant createdAt) {

    public static NotificationResponse from(Notification n) {
        return new NotificationResponse(
                n.getId(),
                n.getType(),
                n.getTitle(),
                n.getBody(),
                n.getTripId(),
                n.getBookingId(),
                n.getTargetView(),
                n.isRead(),
                n.getReadAt(),
                n.getCreatedAt());
    }
}
