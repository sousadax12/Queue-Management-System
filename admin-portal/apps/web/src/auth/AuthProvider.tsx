import {
  type Auth,
  GoogleAuthProvider,
  getRedirectResult,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, createApi } from '../api';
import { needsAccountSetup, resolveAccess } from './access';
import { type AuthActions, AuthContext, type AuthState } from './context';
import { authErrorMessage } from './errors';
import { browserPrefersRedirectSignIn } from './platform';

/**
 * Firebase Auth behind the portal's AuthContext. Google signs in by popup on desktop and by
 * redirect on phones and installed apps; a first Google sign-in sets up the person's account.
 */
export function AuthProvider({
  auth,
  baseUrl,
  apiBaseUrl = baseUrl,
  children,
}: {
  auth: Auth;
  /** Where verification and password-reset emails send the user back to. */
  baseUrl: string;
  /** Where the server answers `/api/*`. */
  apiBaseUrl?: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [redirectError, setRedirectError] = useState<string | null>(null);
  const generation = useRef(0);
  const setupTried = useRef(new Set<string>());

  const api = useMemo(
    () =>
      createApi(apiBaseUrl, async () => {
        if (!auth.currentUser) throw new ApiError(401, 'unauthenticated', 'Sign in first');
        return auth.currentUser.getIdToken();
      }),
    [auth, apiBaseUrl],
  );

  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      setRedirectError(authErrorMessage(err));
    });
  }, [auth]);

  useEffect(
    () =>
      onIdTokenChanged(auth, (user) => {
        const gen = ++generation.current;
        if (!user) {
          setState({ status: 'signedOut' });
          return;
        }
        const who = { uid: user.uid, email: user.email, displayName: user.displayName };
        user.getIdTokenResult().then(
          async (token) => {
            if (gen !== generation.current) return;
            if (needsAccountSetup(token.claims)) {
              // A second pass with still no role means setup did not stick: stop, never loop.
              if (setupTried.current.has(user.uid)) {
                setState({
                  status: 'signedIn',
                  user: who,
                  access: { kind: 'setupFailed', message: 'Your account could not be set up.' },
                });
                return;
              }
              setupTried.current.add(user.uid);
              setState({ status: 'loading' });
              try {
                await api.createAccount();
              } catch (err) {
                if (gen !== generation.current) return;
                setupTried.current.delete(user.uid);
                setState({
                  status: 'signedIn',
                  user: who,
                  access: {
                    kind: 'setupFailed',
                    message:
                      err instanceof ApiError ? err.message : 'Your account could not be set up.',
                  },
                });
                return;
              }
              try {
                // Fires onIdTokenChanged again, now with the new role in the token.
                await user.getIdToken(true);
              } catch {
                // Setup itself worked (it is safe to repeat), so Check again may run it again.
                setupTried.current.delete(user.uid);
                if (gen !== generation.current) return;
                setState({
                  status: 'signedIn',
                  user: who,
                  access: {
                    kind: 'setupFailed',
                    message: 'Your account is ready, but signing in again failed. Try again.',
                  },
                });
              }
              return;
            }
            setState({ status: 'signedIn', user: who, access: resolveAccess(token.claims) });
          },
          (err: unknown) => {
            console.error('Could not read the ID token', err);
            if (gen === generation.current) void signOut(auth);
          },
        );
      }),
    [auth, api],
  );

  const actions = useMemo<AuthActions>(() => {
    const continueUrl = { url: `${baseUrl}/sign-in` };
    return {
      async signInWithGoogle() {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        if (browserPrefersRedirectSignIn()) await signInWithRedirect(auth, provider);
        else await signInWithPopup(auth, provider);
      },
      async signInWithPassword(email, password) {
        await signInWithEmailAndPassword(auth, email, password);
      },
      async sendPasswordReset(email) {
        await sendPasswordResetEmail(auth, email, continueUrl);
      },
      async sendVerificationEmail() {
        if (auth.currentUser) await sendEmailVerification(auth.currentUser, continueUrl);
      },
      async refresh() {
        const user = auth.currentUser;
        if (!user) return;
        await user.reload();
        // Fires onIdTokenChanged with the new claims.
        await user.getIdToken(true);
      },
      async signOut() {
        await signOut(auth);
      },
    };
  }, [auth, baseUrl]);

  const value = useMemo(
    () => ({ state, api, redirectError, ...actions }),
    [state, api, redirectError, actions],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
