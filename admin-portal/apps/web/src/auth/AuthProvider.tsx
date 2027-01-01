import {
  type Auth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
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
import { type Api, ApiError, createApi } from '../api';
import { type Access, needsAccountSetup, resolveAccess } from './access';
import { type AuthActions, AuthContext, type AuthState } from './context';
import { authErrorMessage } from './errors';
import { browserPrefersRedirectSignIn } from './platform';

/** The invited state when invitations wait for this sign-in, else null. */
async function invitedAccess(api: Api): Promise<Access | null> {
  const me = await api.me().catch(() => null);
  return me && me.invites.length > 0 ? { kind: 'invited', invites: me.invites } : null;
}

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
  const refreshedOnLoad = useRef(new Set<string>());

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
        // A cached token can outlive a removal or a role change by up to an hour: the first read
        // per page load asks for a fresh one, which also signs out a person whose sessions were revoked.
        const readToken = async () => {
          if (!refreshedOnLoad.current.has(user.uid)) {
            refreshedOnLoad.current.add(user.uid);
            await user.getIdToken(true).catch(() => undefined);
          }
          return user.getIdTokenResult();
        };
        readToken().then(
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
                if (err instanceof ApiError && err.status === 401) {
                  // The server refused this sign-in's sessions, as after a removal: sign in again.
                  void signOut(auth);
                  return;
                }
                if (err instanceof ApiError && err.code === 'pending_invite') {
                  const invited = await invitedAccess(api);
                  if (gen !== generation.current) return;
                  if (invited) {
                    setState({ status: 'signedIn', user: who, access: invited });
                    return;
                  }
                }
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
            const access = resolveAccess(token.claims);
            if (access.kind === 'noRole' && token.claims.email_verified === true) {
              // A verified person with no role may hold invitations, whichever way they signed in.
              const invited = await invitedAccess(api);
              if (gen !== generation.current) return;
              if (invited) {
                setState({ status: 'signedIn', user: who, access: invited });
                return;
              }
            }
            setState({ status: 'signedIn', user: who, access });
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
      async signUpWithPassword(email, password, returnTo = '/sign-in') {
        const { user } = await createUserWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(user, { url: `${baseUrl}${returnTo}` });
      },
      async sendPasswordReset(email) {
        await sendPasswordResetEmail(auth, email, continueUrl);
      },
      async sendVerificationEmail(returnTo) {
        if (auth.currentUser) {
          await sendEmailVerification(
            auth.currentUser,
            returnTo === undefined ? continueUrl : { url: `${baseUrl}${returnTo}` },
          );
        }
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
