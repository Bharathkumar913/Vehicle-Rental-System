export type UserRole = 'user' | 'admin';
export type VehicleStatus = 'available' | 'maintenance';
export type BookingStatus = 'confirmed' | 'active' | 'completed' | 'cancelled';

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  license_no: string;
  created_at: string;
}

export interface ReservedRange {
  vehicle_id: number;
  start_date: string;
  end_date: string;
  status: string;
}

export interface Vehicle {
  id: number;
  name: string;
  category: string;
  transmission: string;
  seats: number;
  powertrain: string;
  daily_rate: number;
  status: VehicleStatus;
  image_url: string;
  plate_number: string;
  location: string;
  created_at: string;
  reservedRanges?: ReservedRange[];
}

export interface BookingRecord {
  id: number;
  booking_code: string;
  user_id: number;
  vehicle_id: number;
  start_date: string;
  end_date: string;
  days: number;
  daily_rate: number;
  total_price: number;
  pickup_location: string;
  notes: string;
  status: BookingStatus;
  created_at: string;
  vehicle_name: string;
  vehicle_category?: string;
  vehicle_image?: string;
  vehicle_plate: string;
  user_name?: string;
  user_email?: string;
}

export interface AdminMetrics {
  totalVehicles: number;
  availableVehicles: number;
  activeBookings: number;
  totalRevenue: number;
  registeredUsers: number;
}

export interface AuthStatus {
  adminClaimed: boolean;
  envAdminPasscodeConfigured: boolean;
}

export interface ProfileStats {
  totalBookings: number;
  upcomingOrActive: number;
  totalSpend: number;
}
