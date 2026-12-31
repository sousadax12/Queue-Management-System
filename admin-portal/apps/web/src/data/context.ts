import type { Firestore } from 'firebase/firestore';
import { createContext, useContext } from 'react';

export const DbContext = createContext<Firestore | null>(null);

export function useDb(): Firestore {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb() outside <DbContext.Provider>');
  return db;
}
