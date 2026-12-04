import { Car, Search } from 'lucide-react';
import { useState } from 'react';
import type { Vehicle } from '../types';
import { VehicleStatusLabel } from './StatusLabel';

interface FleetCatalogProps {
  vehicles: Vehicle[];
  loading: boolean;
  error: string | null;
  onReserve: (vehicle: Vehicle) => void;
  onRefresh: () => void;
}

const CATEGORIES = ['All', 'Sedan', 'SUV', 'Utility', 'Grand Tourer'];

export function FleetCatalog({
  vehicles,
  loading,
  error,
  onReserve,
  onRefresh,
}: FleetCatalogProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  const filtered = vehicles.filter((v) => {
    if (selectedCategory !== 'All' && v.category !== selectedCategory) return false;
    if (availableOnly && v.status !== 'available') return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.location.toLowerCase().includes(q) ||
        v.powertrain.toLowerCase().includes(q) ||
        v.plate_number.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const availableCount = vehicles.filter((v) => v.status === 'available').length;

  return (
    <div className="space-y-8">
      <section className="border-b border-slate-200 pb-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Fleet Catalog · {availableCount} of {vehicles.length} vehicles ready for dispatch
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Reserve a vehicle with live availability
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Browse active fleet units across Downtown Hub, Airport Terminal 2, and Westside Depot. Pricing and schedule conflicts are verified directly against rental.db.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search model, hub, or plate..."
                aria-label="Search fleet vehicles"
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              Available only
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-100" />
              <div className="p-6 space-y-3">
                <div className="h-5 w-1/2 bg-slate-100 rounded" />
                <div className="h-4 w-3/4 bg-slate-100 rounded" />
                <div className="h-9 w-36 bg-slate-100 rounded mt-4" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Car className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No matching vehicles found
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try clearing your search filter or switching back to all vehicle categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedCategory('All');
              setAvailableOnly(false);
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((vehicle) => {
            const imgBroken = brokenImages[vehicle.id] || !vehicle.image_url;
            const upcomingCount = vehicle.reservedRanges?.length ?? 0;

            return (
              <article
                key={vehicle.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-colors duration-150 hover:border-slate-300"
              >
                <div>
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                    {imgBroken ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-6">
                        <Car className="w-10 h-10 mb-2 text-slate-400" />
                        <span className="text-xs font-medium text-slate-600">
                          {vehicle.name}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={vehicle.image_url}
                        alt={vehicle.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [vehicle.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>

                  <div className="p-6 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                          <span>{vehicle.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{vehicle.plate_number}</span>
                          <span aria-hidden="true">·</span>
                          <span>{vehicle.location}</span>
                        </div>
                        <h2 className="font-display text-xl font-semibold text-slate-900">
                          {vehicle.name}
                        </h2>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-xl font-semibold text-slate-900">
                          ${vehicle.daily_rate}
                        </div>
                        <div className="text-xs text-slate-500">per day</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                      <span>{vehicle.powertrain}</span>
                      <span aria-hidden="true">·</span>
                      <span>{vehicle.transmission}</span>
                      <span aria-hidden="true">·</span>
                      <span>{vehicle.seats} seats</span>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <VehicleStatusLabel status={vehicle.status} />
                    {upcomingCount > 0 && (
                      <span className="text-xs text-slate-500 font-mono-num">
                        · {upcomingCount} scheduled
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={vehicle.status !== 'available'}
                    onClick={() => onReserve(vehicle)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      vehicle.status === 'available'
                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {vehicle.status === 'available' ? 'Reserve Vehicle' : 'In Maintenance'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
