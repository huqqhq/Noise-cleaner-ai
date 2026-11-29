import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowLeft, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider } from './firebase';
import { AdminPanel } from './components/AdminPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NoiseRemoverStudio } from './components/NoiseRemoverStudio';
import { recordDailyVisit } from './utils/usageTracker';

type ActiveTab = 'studio' | 'owner';

function isOwnerHashOrParam(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return hash === '#owner' || params.get('owner') === '1';
}

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    isOwnerHashOrParam() ? 'owner' : 'studio',
  );

  // 1. Track anonymous daily studio visit (write-only; readable solely by owner)
  useEffect(() => {
    void recordDailyVisit();
  }, []);

  // 2. Listen for #owner URL hash changes
  useEffect(() => {
    const onHashChange = () => {
      if (isOwnerHashOrParam()) {
        setActiveTab('owner');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 3. Observe optional Google Auth ONLY for Owner Analytics Portal
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  const handleOwnerSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in window was closed. Please try again.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('studio');
    if (window.location.hash === '#owner') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const openOwnerView = () => {
    setAuthError(null);
    setActiveTab('owner');
  };

  const backToStudio = () => {
    setActiveTab('studio');
    if (window.location.hash === '#owner') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex flex-col">
      {/* Top Bar: Clean & Login-Free for Visitors; Owner Tabs visible ONLY to Owner */}
      <header className="w-full border-b border-white/[0.08] bg-[#0B0D11]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={backToStudio}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Noise Cleaner AI
          </button>

          {isAdmin ? (
            <nav className="flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={backToStudio}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'studio'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Studio
              </button>
              <button
                type="button"
                onClick={openOwnerView}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'owner'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Daily Stats
              </button>
            </nav>
          ) : (
            <span className="text-xs font-medium text-slate-400 hidden sm:inline">
              AI Voice Isolation &amp; Background Noise Removal
            </span>
          )}

          {isAdmin ? (
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-slate-400 truncate max-w-[160px]">
                {user?.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap shrink-0">
              100% Free
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10">
        {activeTab === 'owner' ? (
          !authReady ? (
            <div className="max-w-md mx-auto py-12 text-center text-sm text-slate-400">
              Checking owner access...
            </div>
          ) : !user ? (
            <section className="max-w-md mx-auto my-8 bg-[#12161E] border border-white/[0.08] rounded-2xl p-8 space-y-6">
              <div className="space-y-2 text-center">
                <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/10 border border-amber-500/25 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-amber-400" />
                </div>
                <h1 className="text-xl font-bold text-white">Owner Daily Stats</h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Only the site owner can sign in here to view daily usage counts. Regular users do
                  not need to sign in.
                </p>
              </div>

              <button
                type="button"
                onClick={handleOwnerSignIn}
                disabled={signingIn}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
              >
                <span>{signingIn ? 'Connecting...' : 'Sign in with Owner Google Account'}</span>
              </button>

              {authError && (
                <p className="text-xs text-red-400 text-center" role="alert">
                  {authError}
                </p>
              )}

              <button
                type="button"
                onClick={backToStudio}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Studio</span>
              </button>
            </section>
          ) : !isAdmin ? (
            <section className="max-w-md mx-auto my-8 bg-[#12161E] border border-red-500/30 rounded-2xl p-8 text-center space-y-5">
              <div className="w-12 h-12 mx-auto rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6 text-red-400" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-white">Owner Only</h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  <span className="text-slate-200">{user.email}</span> is not authorized to view
                  daily usage statistics.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                >
                  Sign out
                </button>
                <button
                  type="button"
                  onClick={backToStudio}
                  className="px-4 py-2 rounded-lg border border-white/10 hover:bg-white/[0.05] text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Back to Studio
                </button>
              </div>
            </section>
          ) : (
            <AdminPanel />
          )
        ) : (
          <NoiseRemoverStudio
            user={user}
            subscription={null}
            hasActiveSubscription={true}
            isAdmin={isAdmin}
          />
        )}
      </main>

      {/* Quiet Minimal Footer with Discreet Owner Link */}
      <footer className="border-t border-white/[0.06] py-5 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Noise Cleaner AI · Neural Speech Isolation Studio</span>
          <div className="flex items-center gap-4">
            <span>100% Free · No Login Required</span>
            <button
              type="button"
              onClick={openOwnerView}
              className="text-slate-600 hover:text-slate-300 transition-colors cursor-pointer"
              aria-label="Owner Stats Login"
            >
              Owner
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
