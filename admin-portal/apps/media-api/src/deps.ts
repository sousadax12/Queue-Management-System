import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type { Config } from './config.js';

export interface Deps {
  auth: Auth;
  db: Firestore;
  config: Config;
  /** Epoch millis; injected so tests can age pairing codes. */
  now: () => number;
}
