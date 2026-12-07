import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { services } from '../services/registry';
import { storeQueryCache } from '../services/cache/storeQueryCache';
import { clearCustomerAuthToken, clearPrivateLocalCache } from '../storage/serverSync';
import { storeEvents } from '../storage/storeEvents';
import type {
  AdminDemoSession,
  AdminSignInInput,
  CustomerDemoAccount,
  CustomerPasswordSignInInput,
  CustomerProfileUpdateInput,
  CustomerSignInInput,
  CustomerSignUpInput,
  CustomerSignUpResult,
} from '../types';

interface AuthContextValue {
  customerAccount: CustomerDemoAccount | null;
  adminSession: AdminDemoSession | null;
  isAuthReady: boolean;
  isAdminPasscodeConfigured: boolean;
  authorizedAdminEmail: string;
  customerAuthProviderLabel: string;
  adminAuthProviderLabel: string;
  adminSecurityDisclaimer: string;
  signUpCustomer: (input: CustomerSignUpInput) => Promise<CustomerSignUpResult>;
  signInCustomer: (input: CustomerPasswordSignInInput) => Promise<CustomerDemoAccount>;
  signInCustomerWithGoogle: () => Promise<void>;
  sendCustomerPasswordReset: (email: string) => Promise<void>;
  sendCustomerEmailVerification: (redirectPath?: string) => Promise<void>;
  refreshCustomerAccount: () => Promise<CustomerDemoAccount | null>;
  updateCustomerProfile: (
    input: CustomerProfileUpdateInput
  ) => Promise<CustomerDemoAccount>;
  signInCustomerDemo: (input: CustomerSignInInput) => Promise<CustomerDemoAccount>;
  signOutCustomer: () => Promise<void>;
  setupAdminPasscode: (
    input: AdminSignInInput & { displayName?: string }
  ) => Promise<AdminDemoSession>;
  signInAdminDemo: (input: AdminSignInInput) => Promise<AdminDemoSession>;
  changeAdminPasscode: (currentPasscode: string, nextPasscode: string) => Promise<void>;
  updateAdminProfile: (displayName: string) => Promise<AdminDemoSession>;
  signOutAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const VISIBILITY_HYDRATE_COOLDOWN_MS = 30_000;
const EVENT_HYDRATE_DEDUPE_MS = 800;

function isSameCustomerAccount(
  a: CustomerDemoAccount | null,
  b: CustomerDemoAccount | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.fullName === b.fullName &&
    a.email === b.email &&
    a.emailVerified === b.emailVerified &&
    a.phone === b.phone &&
    a.defaultCity === b.defaultCity &&
    a.avatarUrl === b.avatarUrl &&
    a.whatsappUpdatesOn === b.whatsappUpdatesOn &&
    a.orderUpdatesOn === b.orderUpdatesOn &&
    a.offersOn === b.offersOn
  );
}

function isSameAdminSession(
  a: AdminDemoSession | null,
  b: AdminDemoSession | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.displayName === b.displayName &&
    a.role === b.role
  );
}

function isDeliveryPathname(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.toLowerCase().startsWith('/delivery');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [customerAccount, setCustomerAccount] = useState<CustomerDemoAccount | null>(null);
  const [adminSession, setAdminSession] = useState<AdminDemoSession | null>(null);
  const [isAdminPasscodeConfigured, setIsAdminPasscodeConfigured] = useState<boolean>(() =>
    isSupabaseConfigured()
  );
  const [isAuthReady, setIsAuthReady] = useState(false);

  const hydrateSeqRef = useRef(0);
  const inFlightHydrateRef = useRef<Promise<void> | null>(null);
  const lastHydratedAtRef = useRef(0);
  const passcodeCheckedRef = useRef(isSupabaseConfigured());
  const prevCustomerIdRef = useRef<string | null>(null);
  const prevAdminIdRef = useRef<string | null>(null);

  const hydrate = useCallback(async (options?: { force?: boolean }) => {
    const force = Boolean(options?.force);
    const now = Date.now();

    // Coalesce concurrent/rapid duplicate hydration triggers (e.g. INITIAL_SESSION + mount + storeEvents)
    if (!force && inFlightHydrateRef.current) {
      return inFlightHydrateRef.current;
    }
    if (!force && now - lastHydratedAtRef.current < EVENT_HYDRATE_DEDUPE_MS) {
      return;
    }

    const seq = ++hydrateSeqRef.current;
    const task = (async () => {
      try {
        const shouldCheckPasscode = !passcodeCheckedRef.current;
        const [custResult, adminResult, configuredResult] = await Promise.allSettled([
          services.customerAuth.getCurrentAccount(),
          services.adminAuth.getSession(),
          shouldCheckPasscode
            ? services.adminAuth.isPasscodeConfigured()
            : Promise.resolve(true),
        ]);

        // Ignore stale responses if a newer auth update already happened
        if (seq !== hydrateSeqRef.current) return;

        lastHydratedAtRef.current = Date.now();

        let identityChanged = false;
        if (custResult.status === 'fulfilled') {
          const nextCustId = custResult.value?.id ?? null;
          if (nextCustId !== prevCustomerIdRef.current) {
            if (prevCustomerIdRef.current !== null && !nextCustId) {
              storeQueryCache.clearPrivateTopics();
            } else if (nextCustId !== null) {
              identityChanged = true;
            }
            prevCustomerIdRef.current = nextCustId;
          }
          setCustomerAccount((prev) =>
            isSameCustomerAccount(prev, custResult.value) ? prev : custResult.value
          );
        }
        if (adminResult.status === 'fulfilled') {
          const nextAdminId = adminResult.value?.id ?? null;
          if (nextAdminId !== prevAdminIdRef.current) {
            if (prevAdminIdRef.current !== null && !nextAdminId) {
              storeQueryCache.clearPrivateTopics();
            } else if (nextAdminId !== null) {
              identityChanged = true;
            }
            prevAdminIdRef.current = nextAdminId;
          }
          setAdminSession((prev) =>
            isSameAdminSession(prev, adminResult.value) ? prev : adminResult.value
          );
        }
        if (identityChanged) {
          storeEvents.emit('orders');
          storeEvents.emit('community');
        }
        if (shouldCheckPasscode && configuredResult.status === 'fulfilled') {
          passcodeCheckedRef.current = true;
          setIsAdminPasscodeConfigured(configuredResult.value);
        }
      } finally {
        if (seq === hydrateSeqRef.current) {
          setIsAuthReady(true);
        }
      }
    })();

    inFlightHydrateRef.current = task;
    try {
      await task;
    } finally {
      if (inFlightHydrateRef.current === task) {
        inFlightHydrateRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    // Delivery Portal (/Delivery) uses standalone PIN RPC auth — skip eager customer/admin DB queries
    if (isDeliveryPathname()) {
      setIsAuthReady(true);
    } else {
      void hydrate();
    }

    // Subscribe to internal auth events only (avoid re-hydrating auth on unrelated customer table edits)
    const unsubscribeEvents = storeEvents.subscribe((topic) => {
      if ((topic === 'auth' || topic === 'all') && !isDeliveryPathname()) {
        void hydrate();
      }
    });

    // Subscribe directly to Supabase Auth session lifecycle events so login state
    // survives reloads, token refreshes, OAuth callbacks, Back/Forward, and multi-tab sync
    let unsubscribeSupabaseAuth: (() => void) | undefined;
    if (isSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        const {
          data: { subscription },
        } = client.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') {
            hydrateSeqRef.current += 1;
            lastHydratedAtRef.current = Date.now();
            prevCustomerIdRef.current = null;
            prevAdminIdRef.current = null;
            clearCustomerAuthToken();
            clearPrivateLocalCache();
            storeQueryCache.clearPrivateTopics();
            setCustomerAccount(null);
            setAdminSession(null);
            setIsAuthReady(true);
            storeEvents.emit('orders');
            return;
          }

          if (
            event === 'INITIAL_SESSION' ||
            event === 'SIGNED_IN' ||
            event === 'TOKEN_REFRESHED' ||
            event === 'USER_UPDATED'
          ) {
            if (!session) {
              hydrateSeqRef.current += 1;
              lastHydratedAtRef.current = Date.now();
              if (prevCustomerIdRef.current !== null || prevAdminIdRef.current !== null) {
                prevCustomerIdRef.current = null;
                prevAdminIdRef.current = null;
                storeQueryCache.clearPrivateTopics();
              }
              setCustomerAccount(null);
              setAdminSession(null);
              setIsAuthReady(true);
              return;
            }
            if (isDeliveryPathname()) {
              return;
            }
            // TOKEN_REFRESHED only refreshes JWT; skip redundant full profile re-fetch unless stale
            if (
              event === 'TOKEN_REFRESHED' &&
              Date.now() - lastHydratedAtRef.current < VISIBILITY_HYDRATE_COOLDOWN_MS
            ) {
              return;
            }
            // Defer Supabase DB queries outside the auth lock callback to prevent deadlocks
            window.setTimeout(() => {
              void hydrate({ force: event === 'SIGNED_IN' || event === 'USER_UPDATED' });
            }, 0);
          }
        });
        unsubscribeSupabaseAuth = () => subscription.unsubscribe();
      } catch {
        // Ignore if client cannot initialize
      }
    }

    // Re-sync session cleanly when returning via browser Back/Forward cache (bfcache) or tab focus (with cooldown)
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !isDeliveryPathname()) {
        void hydrate({ force: true });
      }
    };
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        !isDeliveryPathname() &&
        Date.now() - lastHydratedAtRef.current >= VISIBILITY_HYDRATE_COOLDOWN_MS
      ) {
        void hydrate();
      }
    };
    const handleStorageSync = (event: StorageEvent) => {
      if (
        (event.key === 'giftkart-supabase-auth' || event.key === null) &&
        !isDeliveryPathname()
      ) {
        void hydrate({ force: true });
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorageSync);

    return () => {
      unsubscribeEvents();
      unsubscribeSupabaseAuth?.();
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [hydrate]);

  const signUpCustomer = useCallback(async (input: CustomerSignUpInput) => {
    const result = await services.customerAuth.signUp(input);
    if (result.account) {
      hydrateSeqRef.current += 1;
      lastHydratedAtRef.current = Date.now();
      prevCustomerIdRef.current = result.account.id;
      setCustomerAccount(result.account);
      setIsAuthReady(true);
      storeEvents.emit('orders');
    }
    return result;
  }, []);

  const signInCustomer = useCallback(async (input: CustomerPasswordSignInInput) => {
    const account = await services.customerAuth.signInWithPassword(input);
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    prevCustomerIdRef.current = account.id;
    setCustomerAccount(account);
    setIsAuthReady(true);
    storeEvents.emit('orders');
    return account;
  }, []);

  const signInCustomerWithGoogle = useCallback(async () => {
    await services.customerAuth.signInWithGoogle();
  }, []);

  const sendCustomerPasswordReset = useCallback(async (email: string) => {
    await services.customerAuth.sendPasswordReset(email);
  }, []);

  const sendCustomerEmailVerification = useCallback(async (redirectPath?: string) => {
    await services.customerAuth.sendEmailVerificationMagicLink(redirectPath);
  }, []);

  const refreshCustomerAccount = useCallback(async () => {
    const seq = ++hydrateSeqRef.current;
    const fresh = await services.customerAuth.refreshCurrentAccount();
    if (seq === hydrateSeqRef.current) {
      lastHydratedAtRef.current = Date.now();
      prevCustomerIdRef.current = fresh?.id ?? null;
      setCustomerAccount((prev) => (isSameCustomerAccount(prev, fresh) ? prev : fresh));
      setIsAuthReady(true);
    }
    return fresh;
  }, []);

  const updateCustomerProfile = useCallback(
    async (input: CustomerProfileUpdateInput) => {
      const updated = await services.customerAuth.updateProfile(input);
      hydrateSeqRef.current += 1;
      lastHydratedAtRef.current = Date.now();
      setCustomerAccount(updated);
      return updated;
    },
    []
  );

  const signInCustomerDemo = useCallback(async (input: CustomerSignInInput) => {
    const account = await services.customerAuth.signInDemo(input);
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    prevCustomerIdRef.current = account.id;
    setCustomerAccount(account);
    storeEvents.emit('orders');
    return account;
  }, []);

  const signOutCustomer = useCallback(async () => {
    await services.customerAuth.signOut();
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    prevCustomerIdRef.current = null;
    clearCustomerAuthToken();
    clearPrivateLocalCache();
    storeQueryCache.clearPrivateTopics();
    setCustomerAccount(null);
    storeEvents.emit('orders');
  }, []);

  const setupAdminPasscode = useCallback(
    async (input: AdminSignInInput & { displayName?: string }) => {
      const session = await services.adminAuth.setupPasscode(input);
      hydrateSeqRef.current += 1;
      lastHydratedAtRef.current = Date.now();
      passcodeCheckedRef.current = true;
      prevAdminIdRef.current = session.id;
      setAdminSession(session);
      setIsAdminPasscodeConfigured(true);
      storeEvents.emit('orders');
      return session;
    },
    []
  );

  const signInAdminDemo = useCallback(async (input: AdminSignInInput) => {
    const session = await services.adminAuth.signIn(input);
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    prevAdminIdRef.current = session.id;
    setAdminSession(session);
    storeEvents.emit('orders');
    return session;
  }, []);

  const changeAdminPasscode = useCallback(
    async (currentPasscode: string, nextPasscode: string) => {
      await services.adminAuth.changePasscode(currentPasscode, nextPasscode);
    },
    []
  );

  const updateAdminProfile = useCallback(async (displayName: string) => {
    const updated = await services.adminAuth.updateProfile(displayName);
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    setAdminSession(updated);
    return updated;
  }, []);

  const signOutAdmin = useCallback(async () => {
    await services.adminAuth.signOut();
    hydrateSeqRef.current += 1;
    lastHydratedAtRef.current = Date.now();
    prevAdminIdRef.current = null;
    clearPrivateLocalCache();
    storeQueryCache.clearPrivateTopics();
    setAdminSession(null);
    storeEvents.emit('orders');
  }, []);

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      customerAccount,
      adminSession,
      isAuthReady,
      isAdminPasscodeConfigured,
      authorizedAdminEmail: services.adminAuth.authorizedEmail,
      customerAuthProviderLabel: services.customerAuth.providerLabel,
      adminAuthProviderLabel: services.adminAuth.providerLabel,
      adminSecurityDisclaimer: services.adminAuth.securityDisclaimer,
      signUpCustomer,
      signInCustomer,
      signInCustomerWithGoogle,
      sendCustomerPasswordReset,
      sendCustomerEmailVerification,
      refreshCustomerAccount,
      updateCustomerProfile,
      signInCustomerDemo,
      signOutCustomer,
      setupAdminPasscode,
      signInAdminDemo,
      changeAdminPasscode,
      updateAdminProfile,
      signOutAdmin,
    }),
    [
      customerAccount,
      adminSession,
      isAuthReady,
      isAdminPasscodeConfigured,
      signUpCustomer,
      signInCustomer,
      signInCustomerWithGoogle,
      sendCustomerPasswordReset,
      sendCustomerEmailVerification,
      refreshCustomerAccount,
      updateCustomerProfile,
      signInCustomerDemo,
      signOutCustomer,
      setupAdminPasscode,
      signInAdminDemo,
      changeAdminPasscode,
      updateAdminProfile,
      signOutAdmin,
    ]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
