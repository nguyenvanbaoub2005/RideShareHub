package com.ridesharehub.booking.service;

import com.ridesharehub.auth.entity.User;
import com.ridesharehub.auth.enums.UserRole;
import com.ridesharehub.auth.repository.UserRepository;
import com.ridesharehub.booking.dto.BookingResponse;
import com.ridesharehub.booking.dto.CancelBookingRequest;
import com.ridesharehub.booking.dto.CreateBookingRequest;
import com.ridesharehub.booking.entity.Booking;
import com.ridesharehub.booking.enums.BookingStatus;
import com.ridesharehub.booking.repository.BookingRepository;
import com.ridesharehub.company.entity.TransportCompany;
import com.ridesharehub.company.repository.CompanyRepository;
import com.ridesharehub.notification.enums.NotificationTarget;
import com.ridesharehub.notification.enums.NotificationType;
import com.ridesharehub.notification.service.NotificationService;
import com.ridesharehub.rating.entity.Rating;
import com.ridesharehub.rating.repository.RatingRepository;
import com.ridesharehub.security.AuthPrincipal;
import com.ridesharehub.trip.entity.Trip;
import com.ridesharehub.trip.entity.TripStop;
import com.ridesharehub.trip.enums.TripStatus;
import com.ridesharehub.trip.enums.TripStopStatus;
import com.ridesharehub.trip.repository.TripRepository;
import com.ridesharehub.trip.repository.TripStopRepository;
import com.ridesharehub.trip.service.TripExecutionService;
import com.ridesharehub.trip.service.TripSearchService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * SP2-P2-01: Booking lifecycle (create, get, list, confirm, cancel, no-show).
 * SP2-P2-02: Atomic seat capacity reservation/release with pessimistic row
 * locking
 * and idempotency-key deduplication.
 */
@Service
@Transactional
public class BookingService {

    private static final int MIN_IDEMPOTENCY_KEY_LEN = 8;
    private static final int MAX_IDEMPOTENCY_KEY_LEN = 100;

    private final BookingRepository bookingRepository;
    private final TripRepository tripRepository;
    private final UserRepository userRepository;
    private final TripSearchService tripSearchService;
    private final CompanyRepository companyRepository;
    private final RatingRepository ratingRepository;
    private final TripStopRepository tripStopRepository;
    private final TripExecutionService tripExecutionService;
    private final NotificationService notificationService;
    private final boolean autoConfirm;
    private final long bookCutoffMinutes;
    private final long cancelCutoffMinutes;

    @Autowired
    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            RatingRepository ratingRepository,
            TripStopRepository tripStopRepository,
            TripExecutionService tripExecutionService,
            NotificationService notificationService,
            @Value("${booking.policy.auto-confirm:true}") boolean autoConfirm,
            @Value("${booking.policy.book-cutoff-minutes:15}") long bookCutoffMinutes,
            @Value("${booking.policy.cancel-cutoff-minutes:30}") long cancelCutoffMinutes) {
        this.bookingRepository = bookingRepository;
        this.tripRepository = tripRepository;
        this.userRepository = userRepository;
        this.tripSearchService = tripSearchService;
        this.companyRepository = companyRepository;
        this.ratingRepository = ratingRepository;
        this.tripStopRepository = tripStopRepository;
        this.tripExecutionService = tripExecutionService;
        this.notificationService = notificationService;
        this.autoConfirm = autoConfirm;
        this.bookCutoffMinutes = Math.max(0L, bookCutoffMinutes);
        this.cancelCutoffMinutes = Math.max(0L, cancelCutoffMinutes);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            RatingRepository ratingRepository,
            TripStopRepository tripStopRepository,
            TripExecutionService tripExecutionService,
            boolean autoConfirm,
            long bookCutoffMinutes,
            long cancelCutoffMinutes) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                companyRepository, ratingRepository, tripStopRepository, tripExecutionService, null,
                autoConfirm, bookCutoffMinutes, cancelCutoffMinutes);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            RatingRepository ratingRepository,
            boolean autoConfirm,
            long bookCutoffMinutes,
            long cancelCutoffMinutes) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                companyRepository, ratingRepository, null, null, null,
                autoConfirm, bookCutoffMinutes, cancelCutoffMinutes);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            boolean autoConfirm,
            long bookCutoffMinutes,
            long cancelCutoffMinutes) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                companyRepository, null, null, null, null,
                autoConfirm, bookCutoffMinutes, cancelCutoffMinutes);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            boolean autoConfirm,
            long cancelCutoffMinutes) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                companyRepository, null, null, null, null,
                autoConfirm, 15L, cancelCutoffMinutes);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            CompanyRepository companyRepository,
            boolean autoConfirm) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                companyRepository, null, null, null, null,
                autoConfirm, 15L, 30L);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService,
            boolean autoConfirm) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService,
                null, null, null, null, null,
                autoConfirm, 15L, 30L);
    }

    public BookingService(
            BookingRepository bookingRepository,
            TripRepository tripRepository,
            UserRepository userRepository,
            TripSearchService tripSearchService) {
        this(bookingRepository, tripRepository, userRepository, tripSearchService, null, true);
    }

    // ================================================================== Create
    // Booking

    /**
     * POST /api/v1/trips/{tripId}/bookings
     * Atomically reserves requested seats under a pessimistic Trip lock and creates
     * the Booking.
     */
    public BookingResponse createBooking(
            Long tripId,
            String idempotencyKey,
            CreateBookingRequest req,
            AuthPrincipal principal) {

        requirePassengerRole(principal);
        String key = validateIdempotencyKey(idempotencyKey);
        validateBookingRequest(req);

        // Fast-path idempotency check before acquiring Trip row lock
        Optional<Booking> existing = bookingRepository.findByPassenger_IdAndIdempotencyKey(
                principal.userId(), key);
        if (existing.isPresent()) {
            return verifySameTripAndMap(existing.get(), tripId);
        }

        User passenger = requireActiveUser(principal.userId());

        // Acquire row-level pessimistic write lock on Trip (ADR-002 / SP2-P2-02)
        Trip trip = tripRepository.findByIdForUpdate(tripId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));

        // Re-check idempotency after acquiring lock to guard against same-key race
        Optional<Booking> existingAfterLock = bookingRepository.findByPassenger_IdAndIdempotencyKey(
                principal.userId(), key);
        if (existingAfterLock.isPresent()) {
            return verifySameTripAndMap(existingAfterLock.get(), tripId);
        }

        if (trip.getStatus() == TripStatus.FULL) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Trip is already full — no seats available");
        }
        if (trip.getStatus() != TripStatus.PUBLISHED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Trip is not open for booking (status: " + trip.getStatus() + ")");
        }
        Instant now = Instant.now();
        if (!trip.getDepartureTime().isAfter(now)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Chuyến xe đã khởi hành hoặc đang diễn ra, không thể đặt chỗ.");
        }
        if (bookCutoffMinutes > 0
                && Duration.between(now, trip.getDepartureTime()).toMinutes() < bookCutoffMinutes) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Đã đóng nhận đặt chỗ (cần đặt trước giờ khởi hành ít nhất "
                            + bookCutoffMinutes + " phút).");
        }
        if (trip.getAvailableSeats() < req.seatCount()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Insufficient available seats: requested " + req.seatCount()
                            + ", available " + trip.getAvailableSeats());
        }

        int capacity = trip.getVehicle().getSeatCapacity();
        int bookedBefore = trip.getBookedSeats();
        BigDecimal unitFare = tripSearchService.estimateFare(trip.getFare(), capacity, bookedBefore);
        BigDecimal totalEstimatedFare = unitFare
                .multiply(BigDecimal.valueOf(req.seatCount()))
                .setScale(2, RoundingMode.HALF_UP);

        // Claim seats atomically in the same transaction
        try {
            trip.reserveSeats(req.seatCount());
        } catch (IllegalStateException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, ex.getMessage());
        }
        tripRepository.save(trip);

        Booking booking = new Booking(
                generateBookingCode(),
                trip,
                passenger,
                key,
                req.seatCount(),
                req.pickup().label().strip(),
                req.pickup().latitude(),
                req.pickup().longitude(),
                req.dropoff().label().strip(),
                req.dropoff().latitude(),
                req.dropoff().longitude(),
                totalEstimatedFare,
                autoConfirm);

        Booking saved = bookingRepository.save(booking);
        if (notificationService != null) {
            String routeLabel = trip.getRoute().getOrigin() + " → " + trip.getRoute().getDestination();
            notificationService.notifyUser(
                    passenger,
                    NotificationType.BOOKING_CONFIRMED,
                    autoConfirm ? "Đặt chỗ thành công" : "Đã tiếp nhận yêu cầu đặt chỗ",
                    "Mã vé " + saved.getBookingCode() + " (" + saved.getSeatCount() + " ghế) tuyến "
                            + routeLabel + " cùng " + trip.getCompany().getName() + ".",
                    trip.getId(),
                    saved.getId(),
                    NotificationTarget.BOOKING_DETAIL);
        }
        return BookingResponse.from(saved);
    }

    // ================================================================== Queries

    /** GET /api/v1/bookings/me */
    @Transactional(readOnly = true)
    public List<BookingResponse> listMyBookings(AuthPrincipal principal) {
        requireAuthenticated(principal);
        List<Booking> bookings = bookingRepository.findAllByPassenger_IdOrderByCreatedAtDesc(principal.userId());
        if (bookings.isEmpty() || ratingRepository == null) {
            return bookings.stream().map(BookingResponse::from).toList();
        }
        List<Long> bookingIds = bookings.stream().map(Booking::getId).toList();
        Map<Long, Rating> ratingByBookingId = ratingRepository.findAllByBooking_IdIn(bookingIds)
                .stream()
                .collect(Collectors.toMap(r -> r.getBooking().getId(), Function.identity(), (a, b) -> a));
        return bookings.stream()
                .map(b -> BookingResponse.from(b, ratingByBookingId.get(b.getId())))
                .toList();
    }

    /** GET /api/v1/trips/{tripId}/bookings */
    @Transactional(readOnly = true)
    public List<BookingResponse> listTripBookings(Long tripId, AuthPrincipal principal) {
        requireAuthenticated(principal);
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));
        requireTripOperatorOrAdmin(trip, principal);
        return bookingRepository.findAllByTrip_IdOrderByCreatedAtAsc(tripId)
                .stream()
                .map(BookingResponse::from)
                .toList();
    }

    /** SP2-P2-06: GET /api/v1/companies/{companyId}/bookings/recent */
    @Transactional(readOnly = true)
    public List<BookingResponse> listRecentCompanyBookings(Long companyId, AuthPrincipal principal) {
        requireAuthenticated(principal);
        if (companyRepository != null) {
            TransportCompany company = companyRepository.findById(companyId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Company not found"));
            boolean isAdmin = principal.role() == UserRole.ADMIN;
            boolean isOwner = company.getOwner().getId().equals(principal.userId());
            if (!isAdmin && !isOwner) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN, "Access denied to this company's bookings");
            }
        } else if (principal.role() != UserRole.ADMIN && principal.role() != UserRole.TRANSPORT_COMPANY) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Access denied to this company's bookings");
        }
        return bookingRepository.findRecentByCompanyId(companyId)
                .stream()
                .limit(20)
                .map(BookingResponse::from)
                .toList();
    }

    /** GET /api/v1/bookings/{bookingId} */
    @Transactional(readOnly = true)
    public BookingResponse getBooking(Long bookingId, AuthPrincipal principal) {
        requireAuthenticated(principal);
        Booking booking = requireBooking(bookingId);
        requireBookingViewer(booking, principal);
        Rating rating = ratingRepository != null
                ? ratingRepository.findByBooking_Id(bookingId).orElse(null)
                : null;
        return BookingResponse.from(booking, rating);
    }

    // ================================================================== Lifecycle
    // Transitions

    /**
     * POST /api/v1/bookings/{bookingId}/cancel
     * Cancels a PENDING or CONFIRMED booking and releases its reserved seats once.
     */
    public BookingResponse cancelBooking(
            Long bookingId,
            String idempotencyKey,
            CancelBookingRequest req,
            AuthPrincipal principal) {

        requireAuthenticated(principal);
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            validateIdempotencyKey(idempotencyKey);
        }

        Booking booking = requireBooking(bookingId);
        requireBookingCanceller(booking, principal);

        // Lock Trip row to release seats atomically
        Trip trip = tripRepository.findByIdForUpdate(booking.getTrip().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));

        if (trip.getStatus() == TripStatus.COMPLETED || trip.getStatus() == TripStatus.IN_PROGRESS) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Cannot cancel booking when trip is in progress or completed");
        }
        if (booking.getStatus() != BookingStatus.PENDING
                && booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Booking cannot be cancelled in status: " + booking.getStatus());
        }
        if (principal.role() == UserRole.PASSENGER && cancelCutoffMinutes > 0) {
            Instant cutoff = trip.getDepartureTime().minus(cancelCutoffMinutes, ChronoUnit.MINUTES);
            if (!Instant.now().isBefore(cutoff)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "Không thể hủy vé trong vòng " + cancelCutoffMinutes + " phút trước giờ khởi hành");
            }
        }

        String reason = req != null ? req.reason() : null;
        booking.cancel(reason);
        trip.releaseSeats(booking.getSeatCount());
        skipStopsForBooking(booking.getId());

        tripRepository.save(trip);
        Booking saved = bookingRepository.save(booking);
        if (notificationService != null) {
            String routeLabel = trip.getRoute().getOrigin() + " → " + trip.getRoute().getDestination();
            notificationService.notifyUser(
                    booking.getPassenger(),
                    NotificationType.BOOKING_CANCELLED,
                    "Đặt chỗ đã bị hủy",
                    "Vé " + booking.getBookingCode() + " tuyến " + routeLabel
                            + (reason != null && !reason.isBlank() ? " (Lý do: " + reason.strip() + ")" : "")
                            + " đã được hủy.",
                    trip.getId(),
                    saved.getId(),
                    NotificationTarget.BOOKING_DETAIL);
        }
        return BookingResponse.from(saved);
    }

    /**
     * POST /api/v1/bookings/{bookingId}/confirm
     * Confirms a PENDING booking (used when auto-confirm policy is disabled).
     */
    public BookingResponse confirmBooking(Long bookingId, AuthPrincipal principal) {
        requireAuthenticated(principal);
        Booking booking = requireBooking(bookingId);
        requireTripOperatorOrAdmin(booking.getTrip(), principal);

        try {
            booking.confirm();
        } catch (IllegalStateException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, ex.getMessage());
        }
        Booking saved = bookingRepository.save(booking);
        if (notificationService != null) {
            Trip trip = booking.getTrip();
            String routeLabel = trip.getRoute().getOrigin() + " → " + trip.getRoute().getDestination();
            notificationService.notifyUser(
                    booking.getPassenger(),
                    NotificationType.BOOKING_CONFIRMED,
                    "Nhà xe đã xác nhận đặt chỗ",
                    "Mã vé " + booking.getBookingCode() + " tuyến " + routeLabel + " đã được xác nhận.",
                    trip.getId(),
                    saved.getId(),
                    NotificationTarget.BOOKING_DETAIL);
        }
        return BookingResponse.from(saved);
    }

    /**
     * POST /api/v1/bookings/{bookingId}/no-show
     * Marks a booking as NO_SHOW, skips its PICKUP/DROPOFF TripStops, releases its seats once,
     * and notifies live tracking subscribers.
     */
    public BookingResponse markNoShow(
            Long bookingId,
            CancelBookingRequest req,
            AuthPrincipal principal) {

        requireAuthenticated(principal);
        Booking booking = requireBooking(bookingId);
        requireTripOperatorOrAdmin(booking.getTrip(), principal);

        Trip trip = tripRepository.findByIdForUpdate(booking.getTrip().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Trip not found"));

        if (trip.getStatus() == TripStatus.COMPLETED || trip.getStatus() == TripStatus.CANCELLED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Không thể đánh dấu vắng mặt khi chuyến đi đã kết thúc hoặc đã hủy");
        }
        if (principal.role() == UserRole.DRIVER && trip.getStatus() != TripStatus.IN_PROGRESS) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Tài xế chỉ có thể đánh dấu khách vắng mặt khi chuyến đang chạy (IN_PROGRESS)");
        }
        if (booking.getStatus() != BookingStatus.PENDING
                && booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Booking cannot be marked NO_SHOW in status: " + booking.getStatus());
        }

        String reason = req != null ? req.reason() : null;
        booking.markNoShow(reason);
        trip.releaseSeats(booking.getSeatCount());
        skipStopsForBooking(booking.getId());

        tripRepository.save(trip);
        Booking saved = bookingRepository.save(booking);
        if (tripExecutionService != null) {
            tripExecutionService.broadcastBookingNoShow(trip);
        }
        if (notificationService != null) {
            String routeLabel = trip.getRoute().getOrigin() + " → " + trip.getRoute().getDestination();
            notificationService.notifyUser(
                    booking.getPassenger(),
                    NotificationType.BOOKING_NO_SHOW,
                    "Đặt chỗ được ghi nhận vắng mặt",
                    "Vé " + booking.getBookingCode() + " tuyến " + routeLabel
                            + " đã được đánh dấu vắng mặt tại điểm đón.",
                    trip.getId(),
                    saved.getId(),
                    NotificationTarget.BOOKING_DETAIL);
        }
        return BookingResponse.from(saved);
    }

    private void skipStopsForBooking(Long bookingId) {
        if (tripStopRepository == null || bookingId == null) {
            return;
        }
        List<TripStop> stops = tripStopRepository.findAllByBooking_Id(bookingId);
        for (TripStop stop : stops) {
            if (stop.getStatus() != TripStopStatus.COMPLETED
                    && stop.getStatus() != TripStopStatus.SKIPPED) {
                stop.markSkipped();
                tripStopRepository.save(stop);
            }
        }
    }

    // ================================================================== Helpers

    private Booking requireBooking(Long bookingId) {
        return bookingRepository.findByIdWithDetails(bookingId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Booking not found"));
    }

    private User requireActiveUser(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
        if (!user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "User account is locked");
        }
        return user;
    }

    private static void requireAuthenticated(AuthPrincipal principal) {
        if (principal == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthenticated");
        }
    }

    private static void requirePassengerRole(AuthPrincipal principal) {
        requireAuthenticated(principal);
        if (principal.role() != UserRole.PASSENGER) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Only PASSENGER accounts can create bookings");
        }
    }

    private static void requireBookingViewer(Booking booking, AuthPrincipal principal) {
        boolean isPassengerOwner = booking.getPassenger().getId().equals(principal.userId());
        boolean isCompanyOwner = booking.getTrip().getCompany().getOwner().getId().equals(principal.userId());
        boolean isDriverRole = principal.role() == UserRole.DRIVER;
        boolean isAdmin = principal.role() == UserRole.ADMIN;

        if (!isPassengerOwner && !isCompanyOwner && !isDriverRole && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Access denied to this booking");
        }
    }

    private static void requireBookingCanceller(Booking booking, AuthPrincipal principal) {
        boolean isPassengerOwner = booking.getPassenger().getId().equals(principal.userId());
        boolean isCompanyOwner = booking.getTrip().getCompany().getOwner().getId().equals(principal.userId());
        boolean isAdmin = principal.role() == UserRole.ADMIN;

        if (!isPassengerOwner && !isCompanyOwner && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Not authorized to cancel this booking");
        }
    }

    private static void requireTripOperatorOrAdmin(Trip trip, AuthPrincipal principal) {
        boolean isCompanyOwner = trip.getCompany().getOwner().getId().equals(principal.userId());
        boolean isAssignedDriver = principal.role() == UserRole.DRIVER
                && (trip.getDriver().getUserId() == null
                        || trip.getDriver().getUserId().equals(principal.userId()));
        boolean isAdmin = principal.role() == UserRole.ADMIN;

        if (!isCompanyOwner && !isAssignedDriver && !isAdmin) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Access denied to this trip's bookings");
        }
    }

    private static String validateIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Idempotency-Key header is required");
        }
        String trimmed = idempotencyKey.strip();
        if (trimmed.length() < MIN_IDEMPOTENCY_KEY_LEN || trimmed.length() > MAX_IDEMPOTENCY_KEY_LEN) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Idempotency-Key must be between 8 and 100 characters");
        }
        return trimmed;
    }

    private static void validateBookingRequest(CreateBookingRequest req) {
        if (req == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is required");
        }
        if (req.seatCount() <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT, "seatCount must be at least 1");
        }
        if (req.pickup() == null || req.pickup().label() == null || req.pickup().label().isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT, "Pickup address is required");
        }
        if (req.dropoff() == null || req.dropoff().label() == null || req.dropoff().label().isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT, "Dropoff address is required");
        }
        String pickupLabel = req.pickup().label().strip();
        String dropoffLabel = req.dropoff().label().strip();
        if (pickupLabel.equalsIgnoreCase(dropoffLabel)) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT,
                    "Pickup and dropoff addresses must be different");
        }
    }

    private static BookingResponse verifySameTripAndMap(Booking existing, Long requestedTripId) {
        if (!existing.getTrip().getId().equals(requestedTripId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Idempotency-Key was already used for another trip");
        }
        return BookingResponse.from(existing);
    }

    private static String generateBookingCode() {
        String randomPart = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        return "BK-" + randomPart;
    }
}
