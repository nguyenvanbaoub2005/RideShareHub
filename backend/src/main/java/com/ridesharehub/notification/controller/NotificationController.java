package com.ridesharehub.notification.controller;

import com.ridesharehub.common.response.ApiResponse;
import com.ridesharehub.notification.dto.NotificationListResponse;
import com.ridesharehub.notification.dto.NotificationResponse;
import com.ridesharehub.notification.service.NotificationService;
import com.ridesharehub.security.AuthPrincipal;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * ADD-04: User Notification Center endpoints (Figma PA-14).
 *
 * <ul>
 *   <li>GET   /api/v1/notifications              — List my notifications + unreadCount</li>
 *   <li>GET   /api/v1/notifications/unread-count — Lightweight unread badge count</li>
 *   <li>PATCH /api/v1/notifications/{id}/read    — Mark a single notification as read</li>
 *   <li>PATCH /api/v1/notifications/read-all     — Mark all my notifications as read</li>
 * </ul>
 */
@RestController
@RequestMapping({"/api/v1/notifications", "/api/notifications"})
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<NotificationListResponse>> listMyNotifications(
            @RequestParam(name = "unreadOnly", defaultValue = "false") boolean unreadOnly,
            @AuthenticationPrincipal AuthPrincipal principal) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.listMyNotifications(unreadOnly, principal)));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<Map<String, Long>>> getUnreadCount(
            @AuthenticationPrincipal AuthPrincipal principal) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.getUnreadCount(principal)));
    }

    @PatchMapping("/{notificationId}/read")
    public ResponseEntity<ApiResponse<NotificationResponse>> markRead(
            @PathVariable Long notificationId,
            @AuthenticationPrincipal AuthPrincipal principal) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.markRead(notificationId, principal)));
    }

    @PostMapping("/{notificationId}/read")
    public ResponseEntity<ApiResponse<NotificationResponse>> markReadPostAlias(
            @PathVariable Long notificationId,
            @AuthenticationPrincipal AuthPrincipal principal) {
        return markRead(notificationId, principal);
    }

    @PatchMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Long>>> markAllRead(
            @AuthenticationPrincipal AuthPrincipal principal) {
        return ResponseEntity.ok(ApiResponse.success(
                notificationService.markAllRead(principal)));
    }

    @PostMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Long>>> markAllReadPostAlias(
            @AuthenticationPrincipal AuthPrincipal principal) {
        return markAllRead(principal);
    }
}
