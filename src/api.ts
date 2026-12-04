import type {
  AdminMetrics,
  AuthStatus,
  BookingRecord,
  BookingStatus,
  ProfileStats,
  SafeUser,
  Vehicle,
  VehicleStatus,
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    licenseNo?: string;
  }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  claimAdmin: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: SafeUser }>('/api/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginWithPasscode: (passcode: string) =>
    request<{ token: string; user: SafeUser }>('/api/auth/admin-passcode', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  getVehicles: (params?: { category?: string; search?: string; availableOnly?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'All') query.set('category', params.category);
    if (params?.search) query.set('search', params.search);
    if (params?.availableOnly) query.set('availableOnly', 'true');
    const qs = query.toString();
    return request<{ vehicles: Vehicle[] }>(`/api/user/vehicles${qs ? `?${qs}` : ''}`);
  },

  getProfile: (token: string) =>
    request<{ user: SafeUser; stats: ProfileStats }>('/api/user/profile', {}, token),

  updateProfile: (
    token: string,
    payload: { name: string; phone: string; licenseNo: string }
  ) =>
    request<{ user: SafeUser }>(
      '/api/user/profile',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      token
    ),

  getMyBookings: (token: string) =>
    request<{ bookings: BookingRecord[] }>('/api/booking', {}, token),

  createBooking: (
    token: string,
    payload: {
      vehicleId: number;
      startDate: string;
      endDate: string;
      pickupLocation: string;
      notes: string;
    }
  ) =>
    request<{ booking: BookingRecord }>(
      '/api/booking',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  cancelBooking: (token: string, id: number) =>
    request<{ ok: boolean; id: number; status: BookingStatus }>(
      `/api/booking/${id}/cancel`,
      { method: 'PATCH' },
      token
    ),

  getAdminOverview: (token: string) =>
    request<{
      metrics: AdminMetrics;
      bookings: BookingRecord[];
      vehicles: Vehicle[];
      users: SafeUser[];
    }>('/api/admin/overview', {}, token),

  updateBookingStatus: (token: string, id: number, status: BookingStatus) =>
    request<{ ok: boolean; id: number; status: BookingStatus }>(
      `/api/admin/bookings/${id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      token
    ),

  addVehicle: (
    token: string,
    payload: {
      name: string;
      category: string;
      transmission: string;
      seats: number;
      powertrain: string;
      dailyRate: number;
      plateNumber: string;
      location: string;
      imageUrl: string;
    }
  ) =>
    request<{ vehicle: Vehicle }>(
      '/api/admin/vehicles',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  updateVehicle: (
    token: string,
    id: number,
    payload: { status?: VehicleStatus; dailyRate?: number; location?: string }
  ) =>
    request<{ vehicle: Vehicle }>(
      `/api/admin/vehicles/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      token
    ),

  deleteVehicle: (token: string, id: number) =>
    request<{ ok: boolean; id: number }>(
      `/api/admin/vehicles/${id}`,
      { method: 'DELETE' },
      token
    ),
};
