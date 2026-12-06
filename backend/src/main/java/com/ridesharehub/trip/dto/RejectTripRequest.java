package com.ridesharehub.trip.dto;

import jakarta.validation.constraints.Size;

/**
 * ADD-06 (Figma DR-05): Payload when a driver rejects an assigned trip.
 */
public record RejectTripRequest(
        @Size(max = 500, message = "Lý do từ chối tối đa 500 ký tự")
        String reason) { }
