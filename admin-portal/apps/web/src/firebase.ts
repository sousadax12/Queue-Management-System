import { type FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { type Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import { type Firestore, connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import type { AppConfig } from './config';

const connected = new WeakSet<Firestore>();

export function initFirebase(
  config: AppConfig,
  name = '[DEFAULT]',
): { app: FirebaseApp; auth: Auth; db: Firestore } {
  const app = getApps().find((a) => a.name === name) ?? initializeApp(config.firebase, name);
  const auth = getAuth(app);
  if (config.authEmulatorUrl && !auth.emulatorConfig) {
    connectAuthEmulator(auth, config.authEmulatorUrl, { disableWarnings: true });
  }
  // Firestore keeps no offline copy: getFirestore() is memory-only, so no customer data lands in
  // IndexedDB on a shared phone.
  const db = getFirestore(app);
  if (config.firestoreEmulatorHost) {
    const [host = '', port = ''] = config.firestoreEmulatorHost.split(':');
    // connectFirestoreEmulator throws once Firestore has started, so connect each instance once.
    if (!connected.has(db)) {
      connectFirestoreEmulator(db, host, Number(port));
      connected.add(db);
    }
  }
  return { app, auth, db };
}
