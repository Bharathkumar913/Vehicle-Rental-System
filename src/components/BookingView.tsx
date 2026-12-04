import { Calendar, CheckCircle2, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { BookingRecord, SafeUser, Vehicle } from '../types';
import { BookingStatusLabel } from './StatusLabel';

interface BookingViewProps {
  vehicles: Vehicle[];
  selectedVehicleId: number | null;
  user: SafeUser | null;
  token: string | null;
  onSelectVehicle: (id: number) => void;
  onNeedAuth: () => void;
  onBookingChanged: () => void;
}

function addDaysIso(baseDate: string, days: number): string {
  const dt = new Date(`${baseDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function calcDays(start: string, end: string): number {
  if (!start || !end) return 0;
  const s = Date.parse(`${start}T00:00:00Z`);
  const e = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.round((e - s) / (1000 * 60 * 60 * 24));
}

const PICKUP_HUBS = ['Downtown Hub', 'Airport Terminal 2', 'Westside Depot'];

export function BookingView({
  vehicles,
  selectedVehicleId,
  user,
  token,
  onSelectVehicle,
  onNeedAuth,
  onBookingChanged,
}: BookingViewProps) {
  const availableVehicles = vehicles.filter((v) => v.status === 'available');
  const activeVehicle =
    vehicles.find((v) => v.id === selectedVehicleId) ??
    availableVehicles[0] ??
    vehicles[0] ??
    null;

  const [startDate, setStartDate] = useState(() => addDaysIso(todayIso(), 1));
  const [endDate, setEndDate] = useState(() => addDaysIso(todayIso(), 4));
  const [pickupLocation, setPickupLocation] = useState(activeVehicle?.location || PICKUP_HUBS[0]);
  const [notes, setNotes] = useState('');

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (activeVehicle) {
      setPickupLocation(activeVehicle.location);
    }
  }, [activeVehicle?.id]);

  const loadBookings = async () => {
    if (!token) {
      setBookings([]);
      return;
    }
    setLoadingBookings(true);
    try {
      const res = await api.getMyBookings(token);
      setBookings(res.bookings);
    } catch {
      // handled silently or via empty state
    } finally {
      setLoadingBookings(false);
    }
  };

  useEffect(() => {
    loadBookings();
  }, [token]);

  const days = calcDays(startDate, endDate);
  const validRange = days >= 1 && days <= 90;
  const estimatedTotal = activeVehicle && validRange ? activeVehicle.daily_rate * days : 0;

  const conflictRange = activeVehicle?.reservedRanges?.find(
    (r) => r.start_date < endDate && r.end_date > startDate
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!user || !token) {
      onNeedAuth();
      return;
    }
    if (!activeVehicle) {
      setFormError('Please select a vehicle.');
      return;
    }
    if (!validRange) {
      setFormError('Return date must be at least 1 day after pickup (maximum 90 days).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createBooking(token, {
        vehicleId: activeVehicle.id,
        startDate,
        endDate,
        pickupLocation,
        notes,
      });
      setFormSuccess(
        `Reservation ${res.booking.booking_code} confirmed for ${activeVehicle.name}.`
      );
      setNotes('');
      await loadBookings();
      onBookingChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: number) => {
    if (!token) return;
    setCancellingId(id);
    try {
      await api.cancelBooking(token, id);
      await loadBookings();
      onBookingChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-10">
      <section className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-slate-500">Reservation Desk</p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 mt-1">
          Schedule a rental &amp; manage bookings
        </h1>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Booking Form */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              New Reservation
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Dates are checked for scheduling overlaps before confirmation.
            </p>
          </div>

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {formError}
            </div>
          )}

          {formSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{formSuccess}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="bk-vehicle">
                Select Vehicle
              </label>
              <select
                id="bk-vehicle"
                value={activeVehicle?.id ?? ''}
                onChange={(e) => onSelectVehicle(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.status !== 'available'}>
                    {v.name} — ${v.daily_rate}/day ({v.status === 'available' ? v.location : 'Maintenance'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="bk-start">
                  Pickup Date
                </label>
                <input
                  id="bk-start"
                  type="date"
                  required
                  value={startDate}
                  min={todayIso()}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="bk-end">
                  Return Date
                </label>
                <input
                  id="bk-end"
                  type="date"
                  required
                  value={endDate}
                  min={startDate || todayIso()}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>

            {conflictRange && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                Conflict detected: this unit is already reserved from{' '}
                <span className="font-mono-num font-medium">{conflictRange.start_date}</span> to{' '}
                <span className="font-mono-num font-medium">{conflictRange.end_date}</span>.
              </p>
            )}

            {activeVehicle?.reservedRanges && activeVehicle.reservedRanges.length > 0 && !conflictRange && (
              <div className="text-xs text-slate-500 space-y-1">
                <p className="font-medium text-slate-700">Existing reservations on this unit:</p>
                {activeVehicle.reservedRanges.map((r, idx) => (
                  <p key={idx} className="font-mono-num">
                    {r.start_date} to {r.end_date} ({r.status})
                  </p>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="bk-hub">
                Pickup Hub
              </label>
              <select
                id="bk-hub"
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              >
                {PICKUP_HUBS.map((hub) => (
                  <option key={hub} value={hub}>
                    {hub}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="bk-notes">
                Trip Notes (optional)
              </label>
              <textarea
                id="bk-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Child seat, roof rack, or flight arrival number..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>Daily Rate</span>
                <span className="font-mono-num">
                  ${activeVehicle?.daily_rate ?? 0} / day
                </span>
              </div>
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>Duration</span>
                <span className="font-mono-num">
                  {validRange ? `${days} ${days === 1 ? 'day' : 'days'}` : 'Select valid dates'}
                </span>
              </div>
              <div className="flex items-center justify-between text-base font-semibold text-slate-900 pt-2 border-t border-slate-100">
                <span>Total Quote</span>
                <span className="font-mono-num text-lg">${estimatedTotal.toLocaleString()}</span>
              </div>
            </div>

            {user ? (
              <button
                type="submit"
                disabled={submitting || !validRange || Boolean(conflictRange) || activeVehicle?.status !== 'available'}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors"
              >
                {submitting ? 'Confirming Reservation...' : 'Confirm Reservation'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onNeedAuth}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Sign In to Confirm Reservation
              </button>
            )}
          </form>
        </div>

        {/* Right: User Bookings History */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Your Reservations
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {user ? `Signed in as ${user.name} (${user.email})` : 'Sign in to view your reservation history'}
              </p>
            </div>
            {user && (
              <span className="font-mono-num text-xs text-slate-500">
                {bookings.length} {bookings.length === 1 ? 'record' : 'records'}
              </span>
            )}
          </div>

          {!user ? (
            <div className="p-12 text-center space-y-3">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Sign in to manage trips
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                Create a free renter account or sign in to confirm new bookings and manage existing reservations.
              </p>
              <button
                type="button"
                onClick={onNeedAuth}
                className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                Sign In or Register
              </button>
            </div>
          ) : loadingBookings ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : bookings.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                No reservations yet
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                Use the reservation form on the left to schedule your first trip.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Vehicle</th>
                    <th className="py-3 px-4">Schedule</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono-num text-xs font-medium text-slate-900 whitespace-nowrap">
                        {b.booking_code}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900">{b.vehicle_name}</div>
                        <div className="text-xs text-slate-500">{b.pickup_location}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        <div>{b.start_date}</div>
                        <div className="text-slate-400">to {b.end_date} ({b.days}d)</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-medium text-slate-900 whitespace-nowrap">
                        ${b.total_price.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        <BookingStatusLabel status={b.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {b.status === 'confirmed' ? (
                          <button
                            type="button"
                            disabled={cancellingId === b.id}
                            onClick={() => handleCancel(b.id)}
                            className="px-3 py-1 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
                          >
                            {cancellingId === b.id ? 'Cancelling...' : 'Cancel'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
