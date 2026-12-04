import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';

export type UserRole = 'user' | 'admin';
export type VehicleStatus = 'available' | 'maintenance';
export type BookingStatus = 'confirmed' | 'active' | 'completed' | 'cancelled';

export interface DbUser {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string;
  license_no: string;
  created_at: string;
}

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  license_no: string;
  created_at: string;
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
}

export interface BookingRow {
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
}

const rawDbName = process.env.DATABASE ? path.basename(process.env.DATABASE) : 'rental.db';
const DB_PATH = path.resolve(process.cwd(), rawDbName || 'rental.db');

export const db = new DatabaseSync(DB_PATH);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function toSafeUser(user: DbUser): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    license_no: user.license_no,
    created_at: user.created_at,
  };
}

export function initDb(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'admin')) DEFAULT 'user',
      phone TEXT NOT NULL DEFAULT '',
      license_no TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      transmission TEXT NOT NULL,
      seats INTEGER NOT NULL,
      powertrain TEXT NOT NULL,
      daily_rate INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('available', 'maintenance')) DEFAULT 'available',
      image_url TEXT NOT NULL DEFAULT '',
      plate_number TEXT NOT NULL UNIQUE,
      location TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      days INTEGER NOT NULL,
      daily_rate INTEGER NOT NULL,
      total_price INTEGER NOT NULL,
      pickup_location TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('confirmed', 'active', 'completed', 'cancelled')) DEFAULT 'confirmed',
      created_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) as count FROM vehicles').get() as { count: number };
  if (countRow.count === 0) {
    const now = new Date().toISOString();
    const insertVehicle = db.prepare(`
      INSERT INTO vehicles (
        name, category, transmission, seats, powertrain, daily_rate,
        status, image_url, plate_number, location, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedFleet: Array<[string, string, string, number, string, number, VehicleStatus, string, string, string]> = [
      [
        'Aeon EV Executive Sedan',
        'Sedan',
        'Single-Speed AWD',
        5,
        'Electric · 410 mi range',
        125,
        'available',
        '/src/assets/images/rental_electric_sedan_1796392647377.jpg',
        'RF-402-EV',
        'Downtown Hub',
      ],
      [
        'Horizon H5 Hybrid SUV',
        'SUV',
        '8-Speed Automatic',
        7,
        'Hybrid AWD · 42 mpg',
        145,
        'available',
        '/src/assets/images/rental_urban_suv_1796392647068.jpg',
        'RF-718-HY',
        'Airport Terminal 2',
      ],
      [
        'Transit Pro Cargo Van',
        'Utility',
        'Automatic FWD',
        3,
        'Turbo Diesel · 360 cu ft',
        110,
        'available',
        '/src/assets/images/rental_cargo_van_1796392646317.jpg',
        'RF-209-UT',
        'Westside Depot',
      ],
      [
        'Vantage GT Touring Coupe',
        'Grand Tourer',
        '8-Speed Dual-Clutch',
        2,
        'Twin-Turbo V8 · 520 hp',
        265,
        'available',
        '/src/assets/images/rental_sport_coupe_1796392647908.jpg',
        'RF-901-GT',
        'Downtown Hub',
      ],
    ];

    for (const v of seedFleet) {
      insertVehicle.run(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], now);
    }
  }
}
