import type { Role } from '@qms/contract';
import { createContext, useContext } from 'react';
import type { Api } from '../api';
import type { Access } from './access';

export interface SignedInUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: SignedInUser; access: Access };

export interface AuthActions {
  /** A popup on desktop; a redirect on phones and installed apps, which resolves after the page returns. */
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  /** Creates the password account and sends its verification email, which returns to `returnTo`. */
  signUpWithPassword: (email: string, password: string, returnTo?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendVerificationEmail: (returnTo?: string) => Promise<void>;
  /** Reload the user and force a token refresh, to pick up a new role or a verified email. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

export interface AuthContextValue extends AuthActions {
  state: AuthState;
  /** The server's API, authorised as the signed-in person. */
  api: Api;
  /** Why a Google redirect sign-in failed, once the page is back. */
  redirectError: string | null;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth() outside <AuthProvider>');
  return value;
}

export const ROLE_LABELS: Record<Role, string> = {
  platformAdmin: 'Platform admin',
  orgAdmin: 'Admin',
  manager: 'Manager',
  operator: 'Operator',
};
