import { Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type {
  AdminMetrics,
  BookingRecord,
  BookingStatus,
  SafeUser,
  Vehicle,
} from '../types';
import { BookingStatusLabel, VehicleStatusLabel } from './StatusLabel';

interface AdminConsoleProps {
  user: SafeUser | null;
  token: string | null;
  onOpenAdminAuth: () => void;
  onFleetChanged: () => void;
}

type AdminTab = 'bookings' | 'fleet' | 'users';

const STUDIO_IMAGES = [
  { label: 'Executive Sedan', url: '/src/assets/images/rental_electric_sedan_1796392647377.jpg' },
  { label: 'Hybrid SUV', url: '/src/assets/images/rental_urban_suv_1796392647068.jpg' },
  { label: 'Utility Cargo Van', url: '/src/assets/images/rental_cargo_van_1796392646317.jpg' },
  { label: 'Touring Coupe', url: '/src/assets/images/rental_sport_coupe_1796392647908.jpg' },
];

export function AdminConsole({
  user,
  token,
  onOpenAdminAuth,
  onFleetChanged,
}: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('bookings');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add vehicle form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [vName, setVName] = useState('');
  const [vCategory, setVCategory] = useState('Sedan');
  const [vTransmission, setVTransmission] = useState('Automatic AWD');
  const [vSeats, setVSeats] = useState(5);
  const [vPowertrain, setVPowertrain] = useState('Hybrid · 45 mpg');
  const [vRate, setVRate] = useState(135);
  const [vPlate, setVPlate] = useState('');
  const [vLocation, setVLocation] = useState('Downtown Hub');
  const [vImage, setVImage] = useState(STUDIO_IMAGES[0].url);
  const [addingVehicle, setAddingVehicle] = useState(false);

  const loadOverview = async () => {
    if (!token || user?.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminOverview(token);
      setMetrics(res.metrics);
      setBookings(res.bookings);
      setVehicles(res.vehicles);
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin operations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [token, user?.role]);

  if (!user || !token || user.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold text-slate-900">
            Administrator console locked
          </h1>
          <p className="text-sm text-slate-600">
            {user
              ? 'Your current session is a standard renter account. Sign in with an administrator account to manage fleet operations.'
              : 'Sign in or claim the first-run administrator account to manage fleet vehicles and customer reservations.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAdminAuth}
          className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
        >
          Open Admin Access
        </button>
      </div>
    );
  }

  const handleStatusChange = async (id: number, status: BookingStatus) => {
    setError(null);
    try {
      await api.updateBookingStatus(token, id, status);
      await loadOverview();
      onFleetChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update booking status.');
    }
  };

  const handleToggleMaintenance = async (vehicle: Vehicle) => {
    setError(null);
    try {
      const nextStatus = vehicle.status === 'available' ? 'maintenance' : 'available';
      await api.updateVehicle(token, vehicle.id, { status: nextStatus });
      await loadOverview();
      onFleetChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update vehicle status.');
    }
  };

  const handleDeleteVehicle = async (id: number) => {
    setError(null);
    try {
      await api.deleteVehicle(token, id);
      await loadOverview();
      onFleetChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete vehicle.');
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAddingVehicle(true);
    try {
      await api.addVehicle(token, {
        name: vName,
        category: vCategory,
        transmission: vTransmission,
        seats: Number(vSeats),
        powertrain: vPowertrain,
        dailyRate: Number(vRate),
        plateNumber: vPlate,
        location: vLocation,
        imageUrl: vImage,
      });
      setVName('');
      setVPlate('');
      setShowAddForm(false);
      await loadOverview();
      onFleetChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add vehicle.');
    } finally {
      setAddingVehicle(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Operations Console · {user.email}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 mt-1">
            Fleet &amp; Reservation Administration
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setTab('fleet');
            setShowAddForm((prev) => !prev);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Fleet Vehicle
        </button>
      </section>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {/* 4-column metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Fleet Units</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {metrics?.totalVehicles ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Available for Dispatch</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {metrics?.availableVehicles ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Confirmed / Active Trips</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {metrics?.activeBookings ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Gross Rental Revenue</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            ${(metrics?.totalRevenue ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Add vehicle panel */}
      {showAddForm && (
        <form
          onSubmit={handleAddVehicle}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Register New Fleet Unit
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Model Name</label>
              <input
                type="text"
                required
                value={vName}
                onChange={(e) => setVName(e.target.value)}
                placeholder="Polestar 4 Long Range"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={vCategory}
                onChange={(e) => setVCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Sedan">Sedan</option>
                <option value="SUV">SUV</option>
                <option value="Utility">Utility</option>
                <option value="Grand Tourer">Grand Tourer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plate Number</label>
              <input
                type="text"
                required
                value={vPlate}
                onChange={(e) => setVPlate(e.target.value)}
                placeholder="RF-512-EV"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Daily Rate ($)</label>
              <input
                type="number"
                required
                min={20}
                max={5000}
                value={vRate}
                onChange={(e) => setVRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Powertrain</label>
              <input
                type="text"
                required
                value={vPowertrain}
                onChange={(e) => setVPowertrain(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Transmission</label>
              <input
                type="text"
                required
                value={vTransmission}
                onChange={(e) => setVTransmission(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Seats</label>
              <input
                type="number"
                required
                min={1}
                max={15}
                value={vSeats}
                onChange={(e) => setVSeats(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hub Location</label>
              <input
                type="text"
                required
                value={vLocation}
                onChange={(e) => setVLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-700">Fleet Photo:</label>
              <select
                value={vImage}
                onChange={(e) => setVImage(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                {STUDIO_IMAGES.map((img) => (
                  <option key={img.url} value={img.url}>
                    {img.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={addingVehicle}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {addingVehicle ? 'Saving Unit...' : 'Save Vehicle'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented Workspace Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('bookings')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'bookings' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Reservations ({bookings.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('fleet')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'fleet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Fleet Inventory ({vehicles.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Registered Users ({users.length})
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : tab === 'bookings' ? (
          bookings.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              No reservations recorded in rental.db yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Renter</th>
                    <th className="py-3 px-4">Vehicle</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Update Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs font-medium text-slate-900 whitespace-nowrap">
                        {b.booking_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{b.user_name}</div>
                        <div className="text-xs text-slate-500">{b.user_email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900">{b.vehicle_name}</div>
                        <div className="text-xs text-slate-500 font-mono-num">{b.vehicle_plate}</div>
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        {b.start_date} → {b.end_date} ({b.days}d)
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-medium text-slate-900 whitespace-nowrap">
                        ${b.total_price.toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <BookingStatusLabel status={b.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <select
                          aria-label={`Change status for ${b.booking_code}`}
                          value={b.status}
                          onChange={(e) => handleStatusChange(b.id, e.target.value as BookingStatus)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="active">Active Rental</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'fleet' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-4">Plate</th>
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4">Hub</th>
                  <th className="py-3 px-4 text-right">Daily Rate</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs font-medium text-slate-900 whitespace-nowrap">
                      {v.plate_number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{v.name}</div>
                      <div className="text-xs text-slate-500">{v.category} · {v.powertrain}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{v.location}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-medium text-slate-900">
                      ${v.daily_rate}
                    </td>
                    <td className="py-3 px-4">
                      <VehicleStatusLabel status={v.status} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleMaintenance(v)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        {v.status === 'available' ? 'Set Maintenance' : 'Mark Available'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVehicle(v.id)}
                        aria-label={`Delete ${v.name}`}
                        className="inline-flex items-center p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">License</th>
                  <th className="py-3 px-4">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{u.name}</td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 capitalize">
                      {u.role}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {u.license_no || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-500">
                      {u.created_at.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
