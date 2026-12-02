import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Loader2, LogOut, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  addProcessingRecord,
  clearAllProcessingHistory,
  deleteProcessingRecord,
  deleteUserDocumentTree,
  ensureUserProfile,
  purgeExpiredHistory,
  subscribeProcessingHistory,
  subscribeUserProfile,
  updateUserProfileDetails,
  updateUserRetentionPolicy,
} from '../services/firestoreService';
import type { NewProcessingRecordInput, ProcessingRecord, UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  history: ProcessingRecord[];
  loadingAuth: boolean;
  loadingHistory: boolean;
  isGuest: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<boolean>;
  recordProcessing: (input: NewProcessingRecordInput) => Promise<void>;
  saveProfile: (updates: { displayName: string; photoURL?: string }) => Promise<void>;
  saveRetention: (days: number) => Promise<void>;
  removeHistoryItem: (id: string) => Promise<void>;
  clearHistory: () => Promise<number>;
  deleteAccount: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [history, setHistory] = useState<ProcessingRecord[]>([]);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutResolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;
    let unsubHistory: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = undefined;
      }
      if (unsubHistory) {
        unsubHistory();
        unsubHistory = undefined;
      }

      setUser(firebaseUser);

      if (!firebaseUser) {
        setProfile(null);
        setHistory([]);
        setLoadingAuth(false);
        setLoadingHistory(false);
        return;
      }

      setLoadingHistory(true);
      try {
        const ensured = await ensureUserProfile(firebaseUser);
        setProfile(ensured);
        if (ensured.retentionDays > 0) {
          void purgeExpiredHistory(firebaseUser.uid, ensured.retentionDays);
        }

        unsubProfile = subscribeUserProfile(
          firebaseUser.uid,
          (nextProfile) => {
            if (nextProfile) setProfile(nextProfile);
          },
          (err) => setAuthError(err.message)
        );

        unsubHistory = subscribeProcessingHistory(
          firebaseUser.uid,
          (records) => {
            setHistory(records);
            setLoadingHistory(false);
          },
          (err) => {
            setAuthError(err.message);
            setLoadingHistory(false);
          }
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to initialize account');
        setLoadingHistory(false);
      } finally {
        setLoadingAuth(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubHistory) unsubHistory();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return false;
    }
  }, []);

  const resolveLogoutConfirm = useCallback((confirmed: boolean) => {
    setLogoutConfirmOpen(false);
    setLoggingOut(false);
    const resolve = logoutResolverRef.current;
    logoutResolverRef.current = null;
    if (resolve) resolve(confirmed);
  }, []);

  useEffect(() => {
    if (!logoutConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loggingOut) {
        resolveLogoutConfirm(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [logoutConfirmOpen, loggingOut, resolveLogoutConfirm]);

  const logout = useCallback((): Promise<boolean> => {
    if (!auth.currentUser) return Promise.resolve(false);
    if (logoutResolverRef.current) {
      logoutResolverRef.current(false);
      logoutResolverRef.current = null;
    }
    setLogoutConfirmOpen(true);
    return new Promise<boolean>((resolve) => {
      logoutResolverRef.current = resolve;
    });
  }, []);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    setAuthError(null);
    try {
      await signOut(auth);
      resolveLogoutConfirm(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to sign out');
      resolveLogoutConfirm(false);
    }
  };

  const recordProcessing = useCallback(
    async (input: NewProcessingRecordInput) => {
      if (!user) return; // Guest mode: no permanent saving
      try {
        await addProcessingRecord(user.uid, input);
      } catch (err) {
        console.error('Failed to record processing history:', err);
      }
    },
    [user]
  );

  const saveProfile = useCallback(
    async (updates: { displayName: string; photoURL?: string }) => {
      if (!user) return;
      await updateUserProfileDetails(user.uid, updates);
    },
    [user]
  );

  const saveRetention = useCallback(
    async (days: number) => {
      if (!user) return;
      await updateUserRetentionPolicy(user.uid, days);
      if (days > 0) {
        await purgeExpiredHistory(user.uid, days);
      }
    },
    [user]
  );

  const removeHistoryItem = useCallback(
    async (id: string) => {
      if (!user) return;
      await deleteProcessingRecord(user.uid, id);
    },
    [user]
  );

  const clearHistory = useCallback(async () => {
    if (!user) return 0;
    return await clearAllProcessingHistory(user.uid);
  }, [user]);

  const deleteAccount = useCallback(async () => {
    if (!user) return;
    const current = auth.currentUser;
    if (!current) return;
    try {
      await deleteUserDocumentTree(current.uid);
      await deleteUser(current);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        await reauthenticateWithPopup(current, googleProvider);
        await deleteUserDocumentTree(current.uid);
        await deleteUser(current);
      } else {
        throw err;
      }
    }
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        history,
        loadingAuth,
        loadingHistory,
        isGuest: !user,
        authError,
        signInWithGoogle,
        logout,
        recordProcessing,
        saveProfile,
        saveRetention,
        removeHistoryItem,
        clearHistory,
        deleteAccount,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}

      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          onClick={() => {
            if (!loggingOut) resolveLogoutConfirm(false);
          }}
        >
          <div
            className="max-w-sm w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                  <LogOut className="w-4 h-4" />
                </div>
                <h2
                  id="logout-confirm-title"
                  className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50"
                >
                  Confirm Sign Out
                </h2>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => resolveLogoutConfirm(false)}
                aria-label="Close confirmation dialog"
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Are you sure you want to sign out of{' '}
              <span className="font-medium text-zinc-900 dark:text-zinc-100 break-all">
                {profile?.email || user?.email || 'your Google account'}
              </span>
              ? You will return to Guest Mode.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => resolveLogoutConfirm(false)}
                className="h-10 sm:h-9 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm sm:text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleConfirmLogout()}
                className="h-10 sm:h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {loggingOut ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogOut className="w-3.5 h-3.5" />
                )}
                <span>{loggingOut ? 'Signing out...' : 'OK, Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
