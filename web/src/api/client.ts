/**
 * Thin fetch-based API client.
 * Reads VITE_API_URL from env (default: http://localhost:8080).
 */

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8080';

export interface ApiResponse<T> {
  status: number;
  message: string;
  data: T;
  timestamp: string;
}

export type CompanyStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type VehicleStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'INACTIVE';
export type DriverStatus = 'AVAILABLE' | 'ON_TRIP' | 'INACTIVE';
export type TripStatus = 'DRAFT' | 'PUBLISHED' | 'FULL' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface LocationDto {
  label: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface BookingRecord {
  id: number;
  bookingCode: string;
  passengerId: number;
  passengerName: string;
  passengerEmail?: string | null;
  passengerPhone?: string | null;
  tripId: number;
  routeName?: string;
  origin?: string;
  destination?: string;
  departureTime?: string;
  companyName?: string;
  vehiclePlate?: string;
  vehicleType?: string;
  driverName?: string;
  seatCount: number;
  pickup: LocationDto;
  dropoff: LocationDto;
  fareEstimate: number;
  status: 'PENDING' | 'CONFIRMED' | 'PICKED_UP' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  cancelReason: string | null;
  createdAt: string;
  rated?: boolean;
  ratingScore?: number | null;
}

export interface CompanyResponse {
  id: number;
  name: string;
  address: string;
  contactPhone: string;
  contactEmail: string | null;
  representativeName: string;
  businessInformation?: string | null;
  status: CompanyStatus;
  rejectReason: string | null;
  avgRating: number;
  ratingCount: number;
  version: number;
  createdAt: string;
}

export interface VehicleResponse {
  id: number;
  companyId: number;
  plateNumber: string;
  vehicleType: string;
  brand: string | null;
  model: string | null;
  seatCapacity: number;
  description: string | null;
  imageUrl: string | null;
  status: VehicleStatus;
  createdAt: string;
}

export interface DriverResponse {
  id: number;
  companyId: number;
  fullName: string;
  phone: string;
  licenseNumber: string;
  status: DriverStatus;
  createdAt: string;
}

export interface RouteResponse {
  id: number;
  companyId: number;
  name: string;
  origin: string;
  destination: string;
  estimatedMinutes: number;
  baseFare: number;
  description: string | null;
  createdAt: string;
}

export interface TripResponse {
  id: number;
  routeId: number;
  routeName: string;
  origin: string;
  destination: string;
  estimatedMinutes?: number;
  companyId: number;
  companyName: string;
  vehicleId: number;
  vehiclePlate: string;
  vehicleType?: string;
  seatCapacity: number;
  bookedSeats?: number;
  driverId: number;
  driverName: string;
  departureTime: string;
  fare: number;
  note: string | null;
  status: TripStatus;
  assignmentStatus?: 'ASSIGNED' | 'ACCEPTED' | 'REJECTED';
  rejectionReason?: string | null;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  role: 'PASSENGER' | 'TRANSPORT_COMPANY' | 'DRIVER' | 'ADMIN';
}

// ------------------------------------------------------------------ token store
const TOKEN_KEY = 'rsh_web_access';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

// ------------------------------------------------------------------ http helpers

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const json = (await res.json()) as ApiResponse<T>;

  if (!res.ok) {
    throw new ApiError(json.status, json.message);
  }
  return json.data;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

// ------------------------------------------------------------------ auth
export const authApi = {
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: (accessToken: string) =>
    request<void>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ accessToken }),
    }),

  register: (email: string, password: string, fullName: string, role: 'PASSENGER' | 'TRANSPORT_COMPANY') =>
    request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, fullName, role }),
    }),
};

// ------------------------------------------------------------------ companies (admin)
export const adminApi = {
  listRegistrations: () =>
    request<CompanyResponse[]>('/api/v1/companies/registrations'),

  getCompany: (id: number) =>
    request<CompanyResponse>(`/api/v1/companies/${id}`),

  decide: (id: number, decision: 'APPROVE' | 'REJECT', reason?: string) =>
    request<CompanyResponse>(`/api/v1/admin/companies/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    }),
};

// ------------------------------------------------------------------ company (owner)
export const companyApi = {
  getMyCompanyProfile: () =>
    request<CompanyResponse>('/api/v1/companies/me'),

  registerCompany: (data: {
    name: string;
    phone: string;
    address: string;
    representativeName: string;
    businessInformation: string;
  }) =>
    request<CompanyResponse>('/api/v1/companies/registrations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateMyCompanyProfile: (data: {
    name: string;
    phone: string;
    address: string;
    representativeName: string;
    businessInformation: string;
  }) =>
    request<CompanyResponse>('/api/v1/companies/me', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getMyCompany: (companyId: number) =>
    request<CompanyResponse>(`/api/v1/companies/${companyId}`),

  listRecentBookings: (companyId: number) =>
    request<BookingRecord[]>(`/api/v1/companies/${companyId}/bookings/recent`),

  listVehicles: (companyId: number) =>
    request<VehicleResponse[]>(`/api/v1/companies/${companyId}/vehicles`),

  addVehicle: (
    companyId: number,
    data: {
      plateNumber: string;
      vehicleType: string;
      brand?: string;
      model?: string;
      seatCapacity: number;
      description?: string;
    },
  ) =>
    request<VehicleResponse>(`/api/v1/companies/${companyId}/vehicles`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateVehicle: (
    companyId: number,
    vehicleId: number,
    data: {
      plateNumber: string;
      vehicleType: string;
      brand?: string;
      model?: string;
      seatCapacity: number;
      description?: string;
    },
  ) =>
    request<VehicleResponse>(`/api/v1/companies/${companyId}/vehicles/${vehicleId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  updateVehicleStatus: (companyId: number, vehicleId: number, status: VehicleStatus) =>
    request<VehicleResponse>(
      `/api/v1/companies/${companyId}/vehicles/${vehicleId}/status`,
      {
        method: 'PUT',
        body: JSON.stringify({ status }),
      },
    ),
};

// ------------------------------------------------------------------ drivers
export const driverApi = {
  listDrivers: (companyId: number) =>
    request<DriverResponse[]>(`/api/v1/companies/${companyId}/drivers`),

  addDriver: (
    companyId: number,
    data: {
      fullName: string;
      phone: string;
      licenseNumber: string;
      email?: string;
      password?: string;
    },
  ) =>
    request<DriverResponse>(`/api/v1/companies/${companyId}/drivers`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateDriver: (
    companyId: number,
    driverId: number,
    data: {
      fullName: string;
      phone: string;
      licenseNumber: string;
    },
  ) =>
    request<DriverResponse>(`/api/v1/companies/${companyId}/drivers/${driverId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  updateDriverStatus: (companyId: number, driverId: number, status: DriverStatus) =>
    request<DriverResponse>(
      `/api/v1/companies/${companyId}/drivers/${driverId}/status`,
      {
        method: 'PUT',
        body: JSON.stringify({ status }),
      },
    ),
};

// ------------------------------------------------------------------ routes
export const routeApi = {
  listRoutes: (companyId: number) =>
    request<RouteResponse[]>(`/api/v1/companies/${companyId}/routes`),

  addRoute: (
    companyId: number,
    data: {
      name: string;
      origin: string;
      destination: string;
      estimatedMinutes: number;
      baseFare: number;
      description?: string;
    },
  ) =>
    request<RouteResponse>(`/api/v1/companies/${companyId}/routes`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateRoute: (
    companyId: number,
    routeId: number,
    data: {
      name: string;
      origin: string;
      destination: string;
      estimatedMinutes: number;
      baseFare: number;
      description?: string;
    },
  ) =>
    request<RouteResponse>(`/api/v1/companies/${companyId}/routes/${routeId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteRoute: (companyId: number, routeId: number) =>
    request<void>(`/api/v1/companies/${companyId}/routes/${routeId}`, {
      method: 'DELETE',
    }),
};

// ------------------------------------------------------------------ trips
export const tripApi = {
  listTrips: (companyId: number) =>
    request<TripResponse[]>(`/api/v1/companies/${companyId}/trips`),

  createTrip: (
    companyId: number,
    data: {
      routeId: number;
      vehicleId: number;
      driverId: number;
      departureTime: string;
      fare: number;
      note?: string;
    },
  ) =>
    request<TripResponse>(`/api/v1/companies/${companyId}/trips`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTrip: (
    companyId: number,
    tripId: number,
    data: {
      routeId: number;
      vehicleId: number;
      driverId: number;
      departureTime: string;
      fare: number;
      note?: string;
    },
  ) =>
    request<TripResponse>(`/api/v1/companies/${companyId}/trips/${tripId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  publishTrip: (companyId: number, tripId: number) =>
    request<TripResponse>(`/api/v1/companies/${companyId}/trips/${tripId}/publish`, {
      method: 'POST',
    }),

  cancelTrip: (companyId: number, tripId: number) =>
    request<TripResponse>(`/api/v1/companies/${companyId}/trips/${tripId}/cancel`, {
      method: 'POST',
    }),

  listTripBookings: (companyId: number, tripId: number) =>
    request<BookingRecord[]>(`/api/v1/companies/${companyId}/trips/${tripId}/bookings`),

  confirmBooking: (bookingId: number) =>
    request<BookingRecord>(`/api/v1/bookings/${bookingId}/confirm`, {
      method: 'POST',
    }),

  cancelBooking: (bookingId: number, reason?: string) =>
    request<BookingRecord>(`/api/v1/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: {
        'Idempotency-Key': `web-cancel-${bookingId}-${Date.now()}`,
      },
      body: JSON.stringify({ reason: reason ?? 'Nhà xe hủy đặt chỗ' }),
    }),

  markNoShow: (bookingId: number, reason?: string) =>
    request<BookingRecord>(`/api/v1/bookings/${bookingId}/no-show`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ?? 'Hành khách không có mặt tại điểm đón' }),
    }),
};

// ------------------------------------------------------------------ SP3-P1: TripStops & Route Optimization
export type TripStopType = 'PICKUP' | 'DROPOFF';
export type TripStopStatus = 'PENDING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
export type RouteProposalStatus = 'PROPOSED' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED';

export interface TripStopResponse {
  id: number;
  tripId: number;
  bookingId: number | null;
  bookingCode: string | null;
  passengerName: string;
  passengerPhone?: string | null;
  seatCount: number;
  bookingStatus: string;
  stopType: TripStopType;
  stopOrder: number;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  status: TripStopStatus;
  arrivedAt?: string | null;
  completedAt?: string | null;
  plannedArrivalAt?: string | null;
  proposalId?: number | null;
  ownStop?: boolean | null;
}

export interface RouteProposalStopResponse {
  id: number;
  bookingId: number;
  bookingCode: string;
  passengerName: string;
  seatCount: number;
  stopType: TripStopType;
  stopOrder: number;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  seatDelta: number;
  cumulativeSeatsOnBoard: number;
  distanceFromPrevKm: number;
  etaOffsetMinutes: number;
  plannedArrivalAt?: string | null;
}

export interface RouteProposalResponse {
  id: number;
  tripId: number;
  status: RouteProposalStatus;
  solverEngine: string;
  solverStatus: string;
  totalDistanceKm: number;
  baselineDistanceKm: number;
  distanceSavedKm: number;
  totalDurationMinutes: number;
  maxSeatsOnBoard: number;
  vehicleCapacity: number;
  rejectReason?: string | null;
  createdByUserId?: number | null;
  reviewedByUserId?: number | null;
  reviewedAt?: string | null;
  createdAt: string;
  stops: RouteProposalStopResponse[];
}

export const optimizationApi = {
  listTripStops: (tripId: number) =>
    request<TripStopResponse[]>(`/api/v1/trips/${tripId}/stops`),

  syncTripStops: (tripId: number, orderedStopIds?: number[]) =>
    request<TripStopResponse[]>(`/api/v1/trips/${tripId}/stops`, {
      method: 'POST',
      body: JSON.stringify({ orderedStopIds: orderedStopIds ?? null }),
    }),

  optimizeTrip: (tripId: number) =>
    request<RouteProposalResponse>(`/api/v1/trips/${tripId}/optimize`, {
      method: 'POST',
    }),

  listProposals: (tripId: number) =>
    request<RouteProposalResponse[]>(`/api/v1/trips/${tripId}/proposals`),

  acceptProposal: (tripId: number, proposalId: number) =>
    request<RouteProposalResponse>(`/api/v1/trips/${tripId}/proposals/${proposalId}/accept`, {
      method: 'POST',
    }),

  rejectProposal: (tripId: number, proposalId: number, reason?: string) =>
    request<RouteProposalResponse>(`/api/v1/trips/${tripId}/proposals/${proposalId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ?? null }),
    }),
};

// ------------------------------------------------------------------ SP4-P2-01/02: Monitoring & Incidents
export type TripIncidentType =
  | 'VEHICLE_ISSUE'
  | 'TRAFFIC_ACCIDENT'
  | 'HEAVY_TRAFFIC'
  | 'PASSENGER_NO_SHOW'
  | 'SAFETY_CONCERN'
  | 'OTHER';

export type TripIncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface TripIncidentResponse {
  id: number;
  tripId: number;
  routeName: string;
  origin: string;
  destination: string;
  companyId: number;
  companyName: string;
  vehiclePlate: string;
  driverId: number;
  driverName: string;
  driverPhone?: string | null;
  incidentType: TripIncidentType;
  incidentTypeLabel: string;
  description: string;
  latitude?: number | null;
  longitude?: number | null;
  status: TripIncidentStatus;
  resolutionNote?: string | null;
  resolvedByUserId?: number | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface TripMonitoringSummary {
  tripId: number;
  routeName: string;
  origin: string;
  destination: string;
  companyId: number;
  companyName: string;
  driverName: string;
  driverPhone?: string | null;
  vehiclePlate: string;
  vehicleType: string;
  departureTime: string;
  estimatedMinutes: number;
  status: TripResponse['status'];
  assignmentStatus: 'ASSIGNED' | 'ACCEPTED' | 'REJECTED';
  bookedSeats: number;
  seatCapacity: number;
  currentLat?: number | null;
  currentLng?: number | null;
  speedKmh?: number | null;
  locationUpdatedAt?: string | null;
  locationStale: boolean;
  completedStopsCount: number;
  totalStopsCount: number;
  nextStopAddress?: string | null;
  nextStopType?: TripStopType | null;
  openIncidentsCount: number;
  totalIncidentsCount: number;
}

export interface TripLiveSnapshotResponse {
  eventType: string;
  tripId: number;
  routeName: string;
  origin: string;
  destination: string;
  departureTime: string;
  estimatedMinutes: number;
  tripStatus: TripResponse['status'];
  assignmentStatus: 'ASSIGNED' | 'ACCEPTED' | 'REJECTED';
  companyName: string;
  vehiclePlate: string;
  vehicleType: string;
  driverName: string;
  driverPhone?: string | null;
  currentLat?: number | null;
  currentLng?: number | null;
  heading?: number | null;
  speedKmh?: number | null;
  locationUpdatedAt?: string | null;
  locationStale: boolean;
  nextStop?: TripStopResponse | null;
  etaMinutesToNextStop?: number | null;
  completedStopsCount: number;
  totalStopsCount: number;
  stops: TripStopResponse[];
  recentEvents: string[];
  serverTimestamp: string;
  acceptedProposalId?: number | null;
  routeOptimized?: boolean;
}

export const monitoringApi = {
  listCompanyMonitoringTrips: (companyId: number) =>
    request<TripMonitoringSummary[]>(`/api/v1/companies/${companyId}/monitoring/trips`),

  listAdminMonitoringTrips: () =>
    request<TripMonitoringSummary[]>('/api/v1/admin/monitoring/trips'),

  getTripLiveSnapshot: (tripId: number) =>
    request<TripLiveSnapshotResponse>(`/api/v1/trips/${tripId}/live-snapshot`),

  listCompanyIncidents: (companyId: number, status?: TripIncidentStatus) =>
    request<TripIncidentResponse[]>(
      `/api/v1/companies/${companyId}/incidents${status ? `?status=${status}` : ''}`,
    ),

  listTripIncidents: (tripId: number) =>
    request<TripIncidentResponse[]>(`/api/v1/trips/${tripId}/incidents`),

  listAdminIncidents: (status?: TripIncidentStatus) =>
    request<TripIncidentResponse[]>(
      `/api/v1/admin/incidents${status ? `?status=${status}` : ''}`,
    ),

  resolveIncident: (tripId: number, incidentId: number, resolutionNote?: string) =>
    request<TripIncidentResponse>(`/api/v1/trips/${tripId}/incidents/${incidentId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolutionNote: resolutionNote ?? null }),
    }),
};

// ------------------------------------------------------------------ SP4-P1-01/02: Admin Overview & Read-only Directories
export interface PagedResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface AdminPendingCompanyItem {
  id: number;
  name: string;
  representativeName: string;
  contactPhone: string;
  contactEmail?: string | null;
  address: string;
  createdAt: string;
}

export interface AdminRecentRatingItem {
  id: number;
  bookingCode: string;
  companyName: string;
  driverName: string;
  passengerName: string;
  score: number;
  comment?: string | null;
  createdAt: string;
}

export interface AdminOverviewResponse {
  totalCompanies: number;
  pendingCompanies: number;
  approvedCompanies: number;
  rejectedCompanies: number;
  totalUsers: number;
  passengerCount: number;
  driverUserCount: number;
  companyOwnerCount: number;
  adminCount: number;
  lockedUsersCount: number;
  totalDrivers: number;
  availableDrivers: number;
  onTripDrivers: number;
  inactiveDrivers: number;
  totalTrips: number;
  activeTrips: number;
  upcomingTrips: number;
  completedTrips: number;
  cancelledTrips: number;
  draftTrips: number;
  totalBookings: number;
  confirmedBookings: number;
  pickedUpBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  noShowBookings: number;
  totalRatings: number;
  averageRating: number;
  openIncidentsCount: number;
  pendingCompanyList: AdminPendingCompanyItem[];
  recentRatings: AdminRecentRatingItem[];
}

export interface AdminUserResponse {
  id: number;
  fullName: string;
  email: string;
  phone?: string | null;
  role: 'PASSENGER' | 'DRIVER' | 'TRANSPORT_COMPANY' | 'ADMIN';
  status: 'ACTIVE' | 'LOCKED';
  createdAt: string;
  updatedAt: string;
}

export interface AdminDriverResponse {
  id: number;
  userId?: number | null;
  companyId: number;
  companyName: string;
  fullName: string;
  phone: string;
  licenseNumber: string;
  status: DriverStatus;
  totalTrips: number;
  createdAt: string;
}

export interface AdminTripResponse {
  id: number;
  companyId: number;
  companyName: string;
  routeName: string;
  origin: string;
  destination: string;
  driverName: string;
  driverPhone?: string | null;
  vehiclePlate: string;
  vehicleType: string;
  departureTime: string;
  estimatedMinutes: number;
  fare: number;
  bookedSeats: number;
  seatCapacity: number;
  status: TripStatus;
  assignmentStatus: 'ASSIGNED' | 'ACCEPTED' | 'REJECTED';
  createdAt: string;
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '' && val !== 'ALL') {
      qs.set(key, String(val));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export const adminDirectoryApi = {
  getOverview: () =>
    request<AdminOverviewResponse>('/api/v1/admin/overview'),

  listUsers: (params?: {
    page?: number;
    size?: number;
    role?: string;
    status?: string;
    query?: string;
  }) =>
    request<PagedResponse<AdminUserResponse>>(
      `/api/v1/admin/users${buildQuery({
        page: params?.page ?? 0,
        size: params?.size ?? 10,
        role: params?.role,
        status: params?.status,
        query: params?.query?.trim(),
      })}`,
    ),

  listDrivers: (params?: {
    page?: number;
    size?: number;
    status?: string;
    companyId?: number | string;
    query?: string;
  }) =>
    request<PagedResponse<AdminDriverResponse>>(
      `/api/v1/admin/drivers${buildQuery({
        page: params?.page ?? 0,
        size: params?.size ?? 10,
        status: params?.status,
        companyId: params?.companyId,
        query: params?.query?.trim(),
      })}`,
    ),

  listTrips: (params?: {
    page?: number;
    size?: number;
    status?: string;
    companyId?: number | string;
    query?: string;
  }) =>
    request<PagedResponse<AdminTripResponse>>(
      `/api/v1/admin/trips${buildQuery({
        page: params?.page ?? 0,
        size: params?.size ?? 10,
        status: params?.status,
        companyId: params?.companyId,
        query: params?.query?.trim(),
      })}`,
    ),
};
