import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { AccountView } from './components/AccountView';
import { AdminConsole } from './components/AdminConsole';
import { AuthView } from './components/AuthView';
import { BookingView } from './components/BookingView';
import { FleetCatalog } from './components/FleetCatalog';
import { Navbar } from './components/Navbar';
import type { AppRoute } from './components/Navbar';
import type { SafeUser, Vehicle } from './types';

function resolvePathToRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/user' || clean === '/fleet') return 'fleet';
  if (clean === '/booking') return 'booking';
  if (clean === '/account') return 'account';
  if (clean === '/admin') return 'admin';
  if (clean === '/auth' || clean === '/auth/login' || clean === '/auth/register') return 'auth';
  return 'not-found';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolvePathToRoute(window.location.pathname));
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register' | 'admin'>('login');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SafeUser | null>(null);

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);

  const navigate = useCallback((nextRoute: AppRoute, push = true) => {
    setRoute(nextRoute);
    if (push) {
      const pathMap: Record<AppRoute, string> = {
        fleet: '/',
        booking: '/booking',
        account: '/account',
        admin: '/admin',
        auth: '/auth/login',
        'not-found': '/404',
      };
      window.history.pushState(null, '', pathMap[nextRoute]);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolvePathToRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadVehicles = useCallback(async () => {
    setLoadingVehicles(true);
    setVehiclesError(null);
    try {
      const res = await api.getVehicles();
      setVehicles(res.vehicles);
    } catch (err) {
      setVehiclesError(
        err instanceof ApiError ? err.message : 'Unable to connect to rental.db service.'
      );
    } finally {
      setLoadingVehicles(false);
    }
  }, []);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const handleReserveFromCatalog = (vehicle: Vehicle) => {
    setSelectedVehicleId(vehicle.id);
    navigate('booking');
  };

  const handleAuthSuccess = (nextToken: string, nextUser: SafeUser) => {
    setToken(nextToken);
    setUser(nextUser);
    if (nextUser.role === 'admin' && authInitialMode === 'admin') {
      navigate('admin');
    } else if (selectedVehicleId) {
      navigate('booking');
    } else {
      navigate('fleet');
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    navigate('fleet');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <Navbar
        currentRoute={route}
        user={user}
        onNavigate={(r) => {
          if (r === 'auth') setAuthInitialMode('login');
          navigate(r);
        }}
        onLogout={handleLogout}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8 sm:py-10">
        {route === 'fleet' && (
          <FleetCatalog
            vehicles={vehicles}
            loading={loadingVehicles}
            error={vehiclesError}
            onReserve={handleReserveFromCatalog}
            onRefresh={loadVehicles}
          />
        )}

        {route === 'booking' && (
          <BookingView
            vehicles={vehicles}
            selectedVehicleId={selectedVehicleId}
            user={user}
            token={token}
            onSelectVehicle={(id) => setSelectedVehicleId(id)}
            onNeedAuth={() => {
              setAuthInitialMode('login');
              navigate('auth');
            }}
            onBookingChanged={loadVehicles}
          />
        )}

        {route === 'account' && (
          <AccountView
            user={user}
            token={token}
            onUserUpdated={setUser}
            onNeedAuth={() => {
              setAuthInitialMode('login');
              navigate('auth');
            }}
          />
        )}

        {route === 'admin' && (
          <AdminConsole
            user={user}
            token={token}
            onOpenAdminAuth={() => {
              setAuthInitialMode('admin');
              navigate('auth');
            }}
            onFleetChanged={loadVehicles}
          />
        )}

        {route === 'auth' && (
          <AuthView initialMode={authInitialMode} onSuccess={handleAuthSuccess} />
        )}

        {route === 'not-found' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
            <p className="font-mono-num text-xs font-semibold text-slate-500">404</p>
            <h1 className="font-display text-2xl font-bold text-slate-900">Page not found</h1>
            <p className="text-sm text-slate-600">
              The route you requested does not exist in RentFlow.
            </p>
            <button
              type="button"
              onClick={() => navigate('fleet')}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Return to Fleet
            </button>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>RentFlow Fleet &amp; Rental Management</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('fleet')}
              className="hover:text-slate-900"
            >
              Fleet
            </button>
            <button
              type="button"
              onClick={() => navigate('booking')}
              className="hover:text-slate-900"
            >
              Reservations
            </button>
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="hover:text-slate-900"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
