import { CheckCircle2, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { ProfileStats, SafeUser } from '../types';

interface AccountViewProps {
  user: SafeUser | null;
  token: string | null;
  onUserUpdated: (user: SafeUser) => void;
  onNeedAuth: () => void;
}

export function AccountView({ user, token, onUserUpdated, onNeedAuth }: AccountViewProps) {
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [licenseNo, setLicenseNo] = useState(user?.license_no ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .getProfile(token)
      .then((res) => {
        setStats(res.stats);
        setName(res.user.name);
        setPhone(res.user.phone);
        setLicenseNo(res.user.license_no);
      })
      .catch(() => {
        // ignore transient error
      });
  }, [token]);

  if (!user || !token) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <UserCheck className="w-8 h-8 text-slate-400 mx-auto" />
        <h1 className="font-display text-xl font-bold text-slate-900">Sign in required</h1>
        <p className="text-sm text-slate-600">
          Sign in or register to view your renter profile, driver license details, and trip spend.
        </p>
        <button
          type="button"
          onClick={onNeedAuth}
          className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
        >
          Go to Sign In
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const res = await api.updateProfile(token, { name, phone, licenseNo });
      onUserUpdated(res.user);
      setSavedMsg('Profile details updated in rental.db.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      <section className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-slate-500">
          Renter Account · {user.role === 'admin' ? 'Administrator' : 'Member'}
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 mt-1">
          {user.name}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{user.email}</p>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Reservations</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {stats?.totalBookings ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Upcoming / Active</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {stats?.upcomingOrActive ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Cumulative Spend</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            ${(stats?.totalSpend ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Driver &amp; Contact Information
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Used to expedite vehicle handoff at pickup hubs.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="prof-name">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="prof-phone">
                Phone Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 0148"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="prof-license">
                Driver License Number
              </label>
              <input
                id="prof-license"
                type="text"
                value={licenseNo}
                onChange={(e) => setLicenseNo(e.target.value)}
                placeholder="DL-882410"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
