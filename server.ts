import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  initDb,
  hashPassword,
  verifyPassword,
  toSafeUser,
} from './server/db.ts';
import type {
  DbUser,
  SafeUser,
  Vehicle,
  BookingRow,
  BookingStatus,
  VehicleStatus,
} from './server/db.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SECRET_KEY?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface SessionPayload {
  uid: number;
  role: 'user' | 'admin';
  exp: number;
}

interface AuthedRequest extends Request {
  currentUser?: SafeUser;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.uid !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid) as DbUser | undefined;
  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.currentUser = toSafeUser(user);
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.currentUser || req.currentUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(Date.parse(`${val}T00:00:00Z`));
}

function diffDays(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
}

function generateBookingCode(): string {
  return `RF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function startServer(): Promise<void> {
  initDb();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'rental.db' });
  });

  // =========================================================================
  // Auth Routes (/api/auth/*) — mirrors routes/auth_routes.py
  // =========================================================================
  const authRouter = express.Router();

  authRouter.get('/status', (_req, res) => {
    const adminRow = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    res.json({
      adminClaimed: adminRow.count > 0,
      envAdminPasscodeConfigured: envConfigured,
    });
  });

  authRouter.post('/register', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const licenseNo = typeof req.body?.licenseNo === 'string' ? req.body.licenseNo.trim() : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }
    if (!email.includes('@') || email.length < 5 || email.length > 120) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const createdAt = new Date().toISOString();
    const info = db
      .prepare(
        'INSERT INTO users (name, email, password_hash, role, phone, license_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, email, passwordHash, 'user', phone, licenseNo, createdAt);

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as DbUser;
    const token = signToken({
      uid: created.id,
      role: created.role,
      exp: Date.now() + TOKEN_TTL_MS,
    });
    res.status(201).json({ token, user: toSafeUser(created) });
  });

  authRouter.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUser | undefined;
    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken({
      uid: user.id,
      role: user.role,
      exp: Date.now() + TOKEN_TTL_MS,
    });
    res.json({ token, user: toSafeUser(user) });
  });

  authRouter.post('/admin-claim', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({ error: 'Admin access is managed by server environment configuration.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Admin name must be between 2 and 80 characters.' });
      return;
    }
    if (!email.includes('@') || email.length < 5) {
      res.status(400).json({ error: 'Please provide a valid admin email.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const adminRow = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
      if (adminRow.count > 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'An account with that email already exists.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const createdAt = new Date().toISOString();
      const info = db
        .prepare(
          'INSERT INTO users (name, email, password_hash, role, phone, license_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(name, email, passwordHash, 'admin', '', 'ADMIN-OPS', createdAt);

      const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as DbUser;
      db.exec('COMMIT');

      const token = signToken({
        uid: created.id,
        role: 'admin',
        exp: Date.now() + TOKEN_TTL_MS,
      });
      res.status(201).json({ token, user: toSafeUser(created) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  });

  authRouter.post('/admin-passcode', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (!envPasscode) {
      res.status(400).json({ error: 'Server admin passcode is not configured.' });
      return;
    }
    const provided = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const expectedDigest = crypto.createHash('sha256').update(envPasscode).digest();
    const providedDigest = crypto.createHash('sha256').update(provided).digest();
    if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }

    let adminUser = db.prepare("SELECT * FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get() as
      | DbUser
      | undefined;

    if (!adminUser) {
      const now = new Date().toISOString();
      const placeholderHash = hashPassword(crypto.randomBytes(24).toString('hex'));
      const info = db
        .prepare(
          'INSERT INTO users (name, email, password_hash, role, phone, license_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run('Fleet Administrator', 'admin@rentflow.local', placeholderHash, 'admin', '', 'ADMIN-OPS', now);
      adminUser = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as DbUser;
    }

    const token = signToken({
      uid: adminUser.id,
      role: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
    });
    res.json({ token, user: toSafeUser(adminUser) });
  });

  authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  app.use('/api/auth', authRouter);

  // =========================================================================
  // User Routes (/api/user/*) — mirrors routes/user_routes.py
  // =========================================================================
  const userRouter = express.Router();

  userRouter.get('/vehicles', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const availableOnly = req.query.availableOnly === 'true';

    let vehicles = db.prepare('SELECT * FROM vehicles ORDER BY id ASC').all() as unknown as Vehicle[];
    if (category && category !== 'All') {
      vehicles = vehicles.filter((v) => v.category === category);
    }
    if (availableOnly) {
      vehicles = vehicles.filter((v) => v.status === 'available');
    }
    if (search) {
      vehicles = vehicles.filter(
        (v) =>
          v.name.toLowerCase().includes(search) ||
          v.category.toLowerCase().includes(search) ||
          v.location.toLowerCase().includes(search) ||
          v.powertrain.toLowerCase().includes(search)
      );
    }

    const activeRanges = db
      .prepare(
        "SELECT vehicle_id, start_date, end_date, status FROM bookings WHERE status IN ('confirmed', 'active') ORDER BY start_date ASC"
      )
      .all() as Array<{ vehicle_id: number; start_date: string; end_date: string; status: string }>;

    const result = vehicles.map((v) => ({
      ...v,
      reservedRanges: activeRanges.filter((r) => r.vehicle_id === v.id),
    }));

    res.json({ vehicles: result });
  });

  userRouter.get('/profile', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const stats = db
      .prepare(
        `SELECT
          COUNT(*) as totalBookings,
          COALESCE(SUM(CASE WHEN status IN ('confirmed', 'active') THEN 1 ELSE 0 END), 0) as upcomingOrActive,
          COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_price ELSE 0 END), 0) as totalSpend
        FROM bookings WHERE user_id = ?`
      )
      .get(uid) as { totalBookings: number; upcomingOrActive: number; totalSpend: number };

    res.json({
      user: req.currentUser,
      stats,
    });
  });

  userRouter.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : req.currentUser!.name;
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : req.currentUser!.phone;
    const licenseNo =
      typeof req.body?.licenseNo === 'string' ? req.body.licenseNo.trim() : req.currentUser!.license_no;

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }

    db.prepare('UPDATE users SET name = ?, phone = ?, license_no = ? WHERE id = ?').run(name, phone, licenseNo, uid);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as unknown as DbUser;
    res.json({ user: toSafeUser(updated) });
  });

  app.use('/api/user', userRouter);

  // =========================================================================
  // Booking Routes (/api/booking/*) — mirrors routes/booking_routes.py
  // =========================================================================
  const bookingRouter = express.Router();

  bookingRouter.get('/', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT b.*, v.name as vehicle_name, v.category as vehicle_category, v.image_url as vehicle_image, v.plate_number as vehicle_plate
         FROM bookings b
         JOIN vehicles v ON v.id = b.vehicle_id
         WHERE b.user_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(req.currentUser!.id);
    res.json({ bookings: rows });
  });

  bookingRouter.get('/:id', requireAuth, (req: AuthedRequest, res) => {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }
    const booking = db
      .prepare(
        `SELECT b.*, v.name as vehicle_name, v.category as vehicle_category, v.image_url as vehicle_image, v.plate_number as vehicle_plate
         FROM bookings b
         JOIN vehicles v ON v.id = b.vehicle_id
         WHERE b.id = ?`
      )
      .get(bookingId) as (BookingRow & { user_id: number }) | undefined;

    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.user_id !== req.currentUser!.id && req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({ booking });
  });

  bookingRouter.post('/', requireAuth, (req: AuthedRequest, res) => {
    const vehicleId = Number(req.body?.vehicleId);
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : '';
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate.trim() : '';
    const pickupLocation = typeof req.body?.pickupLocation === 'string' ? req.body.pickupLocation.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 400) : '';

    if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
      res.status(400).json({ error: 'Please select a valid vehicle.' });
      return;
    }
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      res.status(400).json({ error: 'Start and end dates must use YYYY-MM-DD format.' });
      return;
    }

    const days = diffDays(startDate, endDate);
    if (days < 1 || days > 90) {
      res.status(400).json({ error: 'Rental duration must be between 1 and 90 days.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as Vehicle | undefined;
      if (!vehicle) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Selected vehicle does not exist.' });
        return;
      }
      if (vehicle.status !== 'available') {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Selected vehicle is currently in maintenance.' });
        return;
      }

      const overlap = db
        .prepare(
          `SELECT id, start_date, end_date FROM bookings
           WHERE vehicle_id = ?
             AND status IN ('confirmed', 'active')
             AND start_date < ?
             AND end_date > ?
           LIMIT 1`
        )
        .get(vehicleId, endDate, startDate) as { id: number; start_date: string; end_date: string } | undefined;

      if (overlap) {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `Vehicle is already reserved from ${overlap.start_date} to ${overlap.end_date}. Choose different dates.`,
        });
        return;
      }

      const totalPrice = vehicle.daily_rate * days;
      const bookingCode = generateBookingCode();
      const createdAt = new Date().toISOString();
      const location = pickupLocation || vehicle.location;

      const info = db
        .prepare(
          `INSERT INTO bookings (
            booking_code, user_id, vehicle_id, start_date, end_date,
            days, daily_rate, total_price, pickup_location, notes, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
        )
        .run(
          bookingCode,
          req.currentUser!.id,
          vehicleId,
          startDate,
          endDate,
          days,
          vehicle.daily_rate,
          totalPrice,
          location,
          notes,
          createdAt
        );

      const created = db
        .prepare(
          `SELECT b.*, v.name as vehicle_name, v.category as vehicle_category, v.image_url as vehicle_image, v.plate_number as vehicle_plate
           FROM bookings b
           JOIN vehicles v ON v.id = b.vehicle_id
           WHERE b.id = ?`
        )
        .get(Number(info.lastInsertRowid));

      db.exec('COMMIT');
      res.status(201).json({ booking: created });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  });

  bookingRouter.patch('/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      res.status(400).json({ error: 'Invalid booking ID.' });
      return;
    }

    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as BookingRow | undefined;
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.user_id !== req.currentUser!.id && req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'You cannot cancel another user’s booking.' });
      return;
    }
    if (booking.status !== 'confirmed') {
      res.status(409).json({ error: `Cannot cancel a booking with status "${booking.status}".` });
      return;
    }

    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bookingId);
    res.json({ ok: true, id: bookingId, status: 'cancelled' });
  });

  app.use('/api/booking', bookingRouter);

  // =========================================================================
  // Admin Routes (/api/admin/*) — mirrors routes/admin_routes.py
  // =========================================================================
  const adminRouter = express.Router();
  adminRouter.use(requireAuth, requireAdmin);

  adminRouter.get('/overview', (_req, res) => {
    const metrics = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM vehicles) as totalVehicles,
          (SELECT COUNT(*) FROM vehicles WHERE status = 'available') as availableVehicles,
          (SELECT COUNT(*) FROM bookings WHERE status IN ('confirmed', 'active')) as activeBookings,
          (SELECT COALESCE(SUM(total_price), 0) FROM bookings WHERE status != 'cancelled') as totalRevenue,
          (SELECT COUNT(*) FROM users WHERE role = 'user') as registeredUsers`
      )
      .get();

    const bookings = db
      .prepare(
        `SELECT b.*, u.name as user_name, u.email as user_email,
                v.name as vehicle_name, v.plate_number as vehicle_plate
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         JOIN vehicles v ON v.id = b.vehicle_id
         ORDER BY b.created_at DESC`
      )
      .all();

    const vehicles = db.prepare('SELECT * FROM vehicles ORDER BY id ASC').all();
    const users = db
      .prepare('SELECT id, name, email, role, phone, license_no, created_at FROM users ORDER BY created_at DESC')
      .all();

    res.json({ metrics, bookings, vehicles, users });
  });

  adminRouter.patch('/bookings/:id/status', (req, res) => {
    const bookingId = Number(req.params.id);
    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    const allowed: BookingStatus[] = ['confirmed', 'active', 'completed', 'cancelled'];
    if (!Number.isInteger(bookingId) || bookingId <= 0 || !allowed.includes(nextStatus as BookingStatus)) {
      res.status(400).json({ error: 'Valid booking ID and status are required.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM bookings WHERE id = ?').get(bookingId);
    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(nextStatus, bookingId);
    res.json({ ok: true, id: bookingId, status: nextStatus });
  });

  adminRouter.post('/vehicles', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const transmission = typeof req.body?.transmission === 'string' ? req.body.transmission.trim() : '';
    const seats = Number(req.body?.seats);
    const powertrain = typeof req.body?.powertrain === 'string' ? req.body.powertrain.trim() : '';
    const dailyRate = Number(req.body?.dailyRate);
    const plateNumber = typeof req.body?.plateNumber === 'string' ? req.body.plateNumber.trim().toUpperCase() : '';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';

    if (name.length < 2 || !category || !transmission || !powertrain || !plateNumber || !location) {
      res.status(400).json({ error: 'All vehicle fields are required.' });
      return;
    }
    if (!Number.isInteger(seats) || seats < 1 || seats > 15) {
      res.status(400).json({ error: 'Seats must be between 1 and 15.' });
      return;
    }
    if (!Number.isInteger(dailyRate) || dailyRate < 20 || dailyRate > 5000) {
      res.status(400).json({ error: 'Daily rate must be between $20 and $5,000.' });
      return;
    }

    const safeImageUrl =
      imageUrl.startsWith('/src/assets/images/') ? imageUrl : '/src/assets/images/rental_electric_sedan_1796392647377.jpg';

    const duplicatePlate = db.prepare('SELECT id FROM vehicles WHERE plate_number = ?').get(plateNumber);
    if (duplicatePlate) {
      res.status(409).json({ error: 'A vehicle with that plate number already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO vehicles (
          name, category, transmission, seats, powertrain, daily_rate,
          status, image_url, plate_number, location, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?)`
      )
      .run(name, category, transmission, seats, powertrain, dailyRate, safeImageUrl, plateNumber, location, now);

    const created = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ vehicle: created });
  });

  adminRouter.patch('/vehicles/:id', (req, res) => {
    const vehicleId = Number(req.params.id);
    if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
      res.status(400).json({ error: 'Invalid vehicle ID.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as Vehicle | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }

    const nextStatus =
      typeof req.body?.status === 'string' && (req.body.status === 'available' || req.body.status === 'maintenance')
        ? (req.body.status as VehicleStatus)
        : existing.status;
    const nextRate =
      req.body?.dailyRate !== undefined && Number.isInteger(Number(req.body.dailyRate)) && Number(req.body.dailyRate) >= 20
        ? Number(req.body.dailyRate)
        : existing.daily_rate;
    const nextLocation =
      typeof req.body?.location === 'string' && req.body.location.trim().length > 0
        ? req.body.location.trim()
        : existing.location;

    db.prepare('UPDATE vehicles SET status = ?, daily_rate = ?, location = ? WHERE id = ?').run(
      nextStatus,
      nextRate,
      nextLocation,
      vehicleId
    );
    const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    res.json({ vehicle: updated });
  });

  adminRouter.delete('/vehicles/:id', (req, res) => {
    const vehicleId = Number(req.params.id);
    if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
      res.status(400).json({ error: 'Invalid vehicle ID.' });
      return;
    }
    const activeBooking = db
      .prepare("SELECT id FROM bookings WHERE vehicle_id = ? AND status IN ('confirmed', 'active') LIMIT 1")
      .get(vehicleId);
    if (activeBooking) {
      res.status(409).json({ error: 'Cannot remove vehicle with active or confirmed bookings.' });
      return;
    }
    const anyBooking = db.prepare('SELECT id FROM bookings WHERE vehicle_id = ? LIMIT 1').get(vehicleId);
    if (anyBooking) {
      res.status(409).json({ error: 'Vehicle has historical booking records; set status to Maintenance instead.' });
      return;
    }
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(vehicleId);
    res.json({ ok: true, id: vehicleId });
  });

  app.use('/api/admin', adminRouter);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend middleware / static serving
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global 500 error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RentFlow server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RentFlow server:', err);
  process.exit(1);
});
