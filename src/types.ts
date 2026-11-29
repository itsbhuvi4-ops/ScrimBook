export type UserRole = 'player' | 'host' | 'admin';
export type GameName = 'PUBG Mobile' | 'Free Fire';
export type TournamentStatus = 'open' | 'full' | 'closed' | 'cancelled';
export type PageName = 'home' | 'mybookings' | 'host' | 'admin';
export type GameFilter = 'All' | GameName;

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  hostName?: string;
}

export interface Tournament {
  id: string;
  title: string;
  game: GameName | string;
  mode: string;
  map: string;
  entryFee: number;
  prizePool: number;
  maxTeams: number;
  bookedTeams: number;
  playersPerTeam: number;
  startAt: string;
  rules?: string;
  hostId?: string;
  hostName: string;
  status: TournamentStatus;
}

export interface FirestoreTimestamp {
  toMillis?: () => number;
  toDate?: () => Date;
}

export interface Booking {
  tournamentId: string;
  tournamentTitle: string;
  hostId: string;
  playerId: string;
  playerEmail: string;
  teamName: string;
  gameId: string;
  status: string;
  entryFee: number;
  createdAt?: FirestoreTimestamp | string;
}

export interface HostApplication {
  uid: string;
  email: string;
  hostName: string;
  phone: string;
  about: string;
  status: 'pending' | 'approved' | 'rejected';
}

// Minimal typed interfaces for the Firebase v10 compat CDN SDK loaded on window
export interface FirebaseUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  updateProfile(profile: { displayName?: string | null }): Promise<void>;
  getIdToken(forceRefresh?: boolean): Promise<string>;
  getIdTokenResult(): Promise<{ claims: Record<string, unknown> }>;
}

export interface FirebaseDocSnapshot<T = Record<string, unknown>> {
  id: string;
  exists: boolean;
  data(): T;
}

export interface FirebaseQuerySnapshot<T = Record<string, unknown>> {
  empty: boolean;
  size: number;
  docs: Array<FirebaseDocSnapshot<T>>;
}

export interface FirebaseQuery<T = Record<string, unknown>> {
  where(field: string, op: string, value: unknown): FirebaseQuery<T>;
  orderBy(field: string, dir?: 'asc' | 'desc'): FirebaseQuery<T>;
  limit(n: number): FirebaseQuery<T>;
  get(): Promise<FirebaseQuerySnapshot<T>>;
}

export interface FirebaseCollectionRef<T = Record<string, unknown>> extends FirebaseQuery<T> {
  doc(id: string): { get(): Promise<FirebaseDocSnapshot<T>> };
}

export interface FirebaseAuth {
  useEmulator(url: string): void;
  onAuthStateChanged(cb: (user: FirebaseUser | null) => void): void;
  createUserWithEmailAndPassword(email: string, password: string): Promise<{ user: FirebaseUser }>;
  signInWithEmailAndPassword(email: string, password: string): Promise<{ user: FirebaseUser }>;
  signOut(): Promise<void>;
}

export interface FirebaseFirestore {
  useEmulator(host: string, port: number): void;
  collection<T = Record<string, unknown>>(path: string): FirebaseCollectionRef<T>;
}

export interface FirebaseFunctions {
  useEmulator(host: string, port: number): void;
  httpsCallable<TReq = unknown, TRes = unknown>(
    name: string
  ): (data?: TReq) => Promise<{ data: TRes }>;
}

export interface FirebaseCompatApp {
  auth(): FirebaseAuth;
  firestore(): FirebaseFirestore;
  functions(region: string): FirebaseFunctions;
}

export interface FirebaseCompatNamespace {
  initializeApp(config: FirebaseConfig, name?: string): FirebaseCompatApp;
}

declare global {
  interface Window {
    SCRIMBOOK_FIREBASE_CONFIG?: FirebaseConfig;
    firebase?: FirebaseCompatNamespace;
  }
}
