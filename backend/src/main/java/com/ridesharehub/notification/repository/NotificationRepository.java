package com.ridesharehub.notification.repository;

import com.ridesharehub.notification.entity.Notification;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    List<Notification> findTop50ByUser_IdOrderByCreatedAtDescIdDesc(Long userId);

    List<Notification> findTop50ByUser_IdAndReadFalseOrderByCreatedAtDescIdDesc(Long userId);

    long countByUser_IdAndReadFalse(Long userId);

    Optional<Notification> findByIdAndUser_Id(Long id, Long userId);

    @Modifying
    @Query("""
            UPDATE Notification n
            SET n.read = true, n.readAt = :now
            WHERE n.user.id = :userId AND n.read = false
            """)
    int markAllAsReadByUserId(@Param("userId") Long userId, @Param("now") Instant now);
}
