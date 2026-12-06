package com.ridesharehub.notification.entity;

import com.ridesharehub.auth.entity.User;
import com.ridesharehub.notification.enums.NotificationTarget;
import com.ridesharehub.notification.enums.NotificationType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * ADD-04: Persistent user notification for passenger/driver trip & booking events (PA-14).
 */
@Entity
@Table(name = "notifications")
public class Notification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private NotificationType type;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, length = 600)
    private String body;

    @Column(name = "trip_id")
    private Long tripId;

    @Column(name = "booking_id")
    private Long bookingId;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_view", nullable = false, length = 30)
    private NotificationTarget targetView = NotificationTarget.BOOKING_DETAIL;

    @Column(name = "is_read", nullable = false)
    private boolean read = false;

    @Column(name = "read_at")
    private Instant readAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    protected Notification() { }

    public Notification(
            User user,
            NotificationType type,
            String title,
            String body,
            Long tripId,
            Long bookingId,
            NotificationTarget targetView) {
        this.user = user;
        this.type = type != null ? type : NotificationType.SYSTEM;
        this.title = title;
        this.body = body;
        this.tripId = tripId;
        this.bookingId = bookingId;
        this.targetView = targetView != null ? targetView : NotificationTarget.BOOKING_DETAIL;
    }

    public void markRead() {
        if (this.read) {
            return; // Idempotent
        }
        this.read = true;
        this.readAt = Instant.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public NotificationType getType() { return type; }
    public String getTitle() { return title; }
    public String getBody() { return body; }
    public Long getTripId() { return tripId; }
    public Long getBookingId() { return bookingId; }
    public NotificationTarget getTargetView() { return targetView; }
    public boolean isRead() { return read; }
    public Instant getReadAt() { return readAt; }
    public Instant getCreatedAt() { return createdAt; }
}
