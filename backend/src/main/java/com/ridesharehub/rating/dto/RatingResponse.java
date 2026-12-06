package com.ridesharehub.rating.dto;

import com.ridesharehub.rating.entity.Rating;
import java.time.Instant;

public record RatingResponse(
        Long id,
        Long bookingId,
        String bookingCode,
        Long tripId,
        String routeName,
        Long companyId,
        String companyName,
        Long driverId,
        String driverName,
        Long passengerId,
        String passengerName,
        int score,
        int tripScore,
        int driverScore,
        int companyScore,
        String comment,
        Instant createdAt) {

    public static RatingResponse from(Rating r) {
        return new RatingResponse(
                r.getId(),
                r.getBooking().getId(),
                r.getBooking().getBookingCode(),
                r.getTrip().getId(),
                r.getTrip().getRoute().getName(),
                r.getCompany().getId(),
                r.getCompany().getName(),
                r.getDriver().getId(),
                r.getDriver().getFullName(),
                r.getPassenger().getId(),
                r.getPassenger().getFullName(),
                r.getScore(),
                r.getTripScore(),
                r.getDriverScore(),
                r.getCompanyScore(),
                r.getComment(),
                r.getCreatedAt());
    }

    /**
     * ADD-05: Public projection for passengers browsing company reviews on PA-07.
     * Hides other passengers' bookingId, bookingCode, passengerId, and masks full names.
     */
    public static RatingResponse fromPublic(Rating r, Long viewerUserId) {
        boolean isOwnReview = viewerUserId != null && viewerUserId.equals(r.getPassenger().getId());
        if (isOwnReview) {
            return from(r);
        }
        return new RatingResponse(
                r.getId(),
                null,
                null,
                r.getTrip().getId(),
                r.getTrip().getRoute().getName(),
                r.getCompany().getId(),
                r.getCompany().getName(),
                r.getDriver().getId(),
                r.getDriver().getFullName(),
                null,
                maskPassengerName(r.getPassenger().getFullName()),
                r.getScore(),
                r.getTripScore(),
                r.getDriverScore(),
                r.getCompanyScore(),
                r.getComment(),
                r.getCreatedAt());
    }

    static String maskPassengerName(String fullName) {
        if (fullName == null || fullName.isBlank()) {
            return "Hành khách";
        }
        String[] parts = fullName.strip().split("\\s+");
        if (parts.length == 1) {
            String word = parts[0];
            return word.length() <= 1 ? word + "***" : word.charAt(0) + "***";
        }
        if (parts.length == 2) {
            return parts[0] + " " + parts[1].charAt(0) + ".";
        }
        return parts[0] + " *** " + parts[parts.length - 1];
    }
}
