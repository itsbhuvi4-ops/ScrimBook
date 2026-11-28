import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

initializeApp();
setGlobalOptions({ region: 'asia-south1', maxInstances: 10 });

const db = getFirestore();
const auth = getAuth();

type UserRole = 'player' | 'host' | 'admin';
type TournamentStatus = 'open' | 'full' | 'closed' | 'cancelled';

function clean(value: unknown, max = 120): string {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', 'Invalid text field.');
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) {
    throw new HttpsError('invalid-argument', `Text must be 1-${max} characters.`);
  }
  return trimmed;
}

function num(
  value: unknown,
  min: number,
  max: number,
  label: string,
  options: { integer?: boolean } = {}
): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (options.integer && !Number.isInteger(n))) {
    throw new HttpsError('invalid-argument', `Invalid ${label}.`);
  }
  return n;
}

function requireUser(req: CallableRequest<unknown>): string {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }
  return req.auth.uid;
}

function requireAdmin(req: CallableRequest<unknown>): string {
  const uid = requireUser(req);
  if (req.auth?.token.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Administrator access required.');
  }
  return uid;
}

function requireHost(req: CallableRequest<unknown>): string {
  const uid = requireUser(req);
  const role = req.auth?.token.role as string | undefined;
  if (!role || !['host', 'admin'].includes(role)) {
    throw new HttpsError('permission-denied', 'Approved host access required.');
  }
  return uid;
}

export const createPlayerProfile = onCall<{ displayName?: string }>(async (req) => {
  const uid = requireUser(req);
  const name = clean(req.data?.displayName || req.auth?.token.name || req.auth?.token.email, 40);
  const ref = db.collection('users').doc(uid);
  const snap = await ref.get();

  if (!snap.exists) {
    await ref.create({
      uid,
      email: req.auth?.token.email || '',
      displayName: name,
      role: 'player' satisfies UserRole,
      createdAt: FieldValue.serverTimestamp()
    });
  }

  return { ok: true };
});

export const syncMyRole = onCall(async (req) => {
  const uid = requireUser(req);
  const emails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const email = (req.auth?.token.email || '').toLowerCase();

  if (!emails.includes(email)) {
    throw new HttpsError(
      'permission-denied',
      'This account is not on the configured administrator allow-list.'
    );
  }

  await auth.setCustomUserClaims(uid, { role: 'admin' satisfies UserRole });
  await db.collection('users').doc(uid).set(
    {
      uid,
      email,
      role: 'admin' satisfies UserRole,
      displayName: req.auth?.token.name || email,
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  return { ok: true, message: 'Admin role assigned. Sign out and sign in again.' };
});

export const applyForHost = onCall<{ hostName?: string; phone?: string; about?: string }>(
  async (req) => {
    const uid = requireUser(req);
    const hostName = clean(req.data?.hostName, 50);
    const phone = clean(req.data?.phone, 20);
    const about = clean(req.data?.about, 1000);

    const user = await db.collection('users').doc(uid).get();
    const currentRole = user.data()?.role as UserRole | undefined;
    if (user.exists && currentRole && ['host', 'admin'].includes(currentRole)) {
      throw new HttpsError('already-exists', 'Your account already has host access.');
    }

    const ref = db.collection('hostApplications').doc(uid);
    const existing = await ref.get();
    if (existing.exists && existing.data()?.status === 'pending') {
      throw new HttpsError('already-exists', 'You already have a pending application.');
    }

    await ref.set({
      uid,
      email: req.auth?.token.email || '',
      hostName,
      phone,
      about,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp()
    });

    return { ok: true };
  }
);

export const approveHost = onCall<{ applicationId?: string }>(async (req) => {
  requireAdmin(req);
  const id = clean(req.data?.applicationId, 128);
  const ref = db.collection('hostApplications').doc(id);

  const targetUid = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()?.status !== 'pending') {
      throw new HttpsError('not-found', 'Pending application not found.');
    }

    const app = snap.data() as { uid: string; email: string; hostName: string };
    tx.update(ref, {
      status: 'approved',
      reviewedAt: FieldValue.serverTimestamp()
    });
    tx.set(
      db.collection('users').doc(app.uid),
      {
        uid: app.uid,
        email: app.email,
        displayName: app.hostName,
        role: 'host' satisfies UserRole,
        hostName: app.hostName,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return app.uid;
  });

  await auth.setCustomUserClaims(targetUid, { role: 'host' satisfies UserRole });
  return { ok: true };
});

export const rejectHost = onCall<{ applicationId?: string }>(async (req) => {
  requireAdmin(req);
  const id = clean(req.data?.applicationId, 128);
  const ref = db.collection('hostApplications').doc(id);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()?.status !== 'pending') {
      throw new HttpsError('not-found', 'Pending application not found.');
    }
    tx.update(ref, {
      status: 'rejected',
      reviewedAt: FieldValue.serverTimestamp()
    });
  });

  return { ok: true };
});

interface CreateTournamentInput {
  title?: string;
  game?: string;
  mode?: string;
  map?: string;
  entryFee?: number;
  prizePool?: number;
  maxTeams?: number;
  playersPerTeam?: number;
  startAt?: string;
  rules?: string;
}

export const createTournament = onCall<CreateTournamentInput>(async (req) => {
  const uid = requireHost(req);
  const d = req.data || {};

  const title = clean(d.title, 70);
  const game = clean(d.game, 30);
  if (!['PUBG Mobile', 'Free Fire'].includes(game)) {
    throw new HttpsError('invalid-argument', 'Unsupported game.');
  }

  const start = new Date(String(d.startAt || ''));
  if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
    throw new HttpsError('invalid-argument', 'Start time must be in the future.');
  }

  const entryFee = num(d.entryFee, 0, 100000, 'entry fee');
  const prizePool = num(d.prizePool, 0, 10000000, 'prize pool');
  const maxTeams = num(d.maxTeams, 2, 100, 'maximum teams', { integer: true });
  const playersPerTeam = num(d.playersPerTeam, 1, 4, 'players per team', { integer: true });

  const user = await db.collection('users').doc(uid).get();
  const ref = db.collection('tournaments').doc();

  await ref.set({
    title,
    game,
    mode: clean(d.mode, 30),
    map: clean(d.map, 40),
    entryFee,
    prizePool,
    maxTeams,
    playersPerTeam,
    startAt: start.toISOString(),
    rules: typeof d.rules === 'string' ? d.rules.slice(0, 2000) : '',
    hostId: uid,
    hostName:
      (user.data()?.hostName as string | undefined) ||
      (user.data()?.displayName as string | undefined) ||
      req.auth?.token.name ||
      'Community host',
    bookedTeams: 0,
    status: 'open' satisfies TournamentStatus,
    createdAt: FieldValue.serverTimestamp()
  });

  return { ok: true, tournamentId: ref.id };
});

export const createBooking = onCall<{
  tournamentId?: string;
  teamName?: string;
  gameId?: string;
}>(async (req) => {
  const uid = requireUser(req);
  const id = clean(req.data?.tournamentId, 128);
  const teamName = clean(req.data?.teamName, 40);
  const gameId = clean(req.data?.gameId, 40);

  const tRef = db.collection('tournaments').doc(id);
  const bRef = db.collection('bookings').doc();

  await db.runTransaction(async (tx) => {
    const tSnap = await tx.get(tRef);
    if (!tSnap.exists) {
      throw new HttpsError('not-found', 'Tournament not found.');
    }

    const t = tSnap.data() as {
      title: string;
      hostId: string;
      status: TournamentStatus;
      bookedTeams: number;
      maxTeams: number;
      entryFee: number;
    };

    if (t.status !== 'open' || t.bookedTeams >= t.maxTeams) {
      throw new HttpsError('failed-precondition', 'This tournament is full or closed.');
    }

    const dup = await tx.get(
      db
        .collection('bookings')
        .where('tournamentId', '==', id)
        .where('playerId', '==', uid)
        .where('status', 'in', ['confirmed', 'pending'])
        .limit(1)
    );
    if (!dup.empty) {
      throw new HttpsError('already-exists', 'You already booked this tournament.');
    }

    tx.create(bRef, {
      tournamentId: id,
      tournamentTitle: t.title,
      hostId: t.hostId,
      playerId: uid,
      playerEmail: req.auth?.token.email || '',
      teamName,
      gameId,
      status: 'confirmed',
      entryFee: t.entryFee,
      createdAt: FieldValue.serverTimestamp()
    });

    const count = t.bookedTeams + 1;
    tx.update(tRef, {
      bookedTeams: count,
      status: (count >= t.maxTeams ? 'full' : 'open') satisfies TournamentStatus,
      updatedAt: FieldValue.serverTimestamp()
    });
  });

  return { ok: true, bookingId: bRef.id };
});

export const setTournamentStatus = onCall<{
  tournamentId?: string;
  status?: string;
}>(async (req) => {
  const uid = requireHost(req);
  const id = clean(req.data?.tournamentId, 128);
  const requestedStatus = clean(req.data?.status, 20);

  if (!['open', 'closed', 'cancelled'].includes(requestedStatus)) {
    throw new HttpsError('invalid-argument', 'Invalid tournament status.');
  }

  const ref = db.collection('tournaments').doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Tournament not found.');
  }

  const t = snap.data() as { hostId: string; bookedTeams: number; maxTeams: number };
  if (req.auth?.token.role !== 'admin' && t.hostId !== uid) {
    throw new HttpsError('permission-denied', 'You can only manage your own tournaments.');
  }

  const nextStatus: TournamentStatus =
    requestedStatus === 'open' && t.bookedTeams >= t.maxTeams
      ? 'full'
      : (requestedStatus as TournamentStatus);

  await ref.update({
    status: nextStatus,
    updatedAt: FieldValue.serverTimestamp()
  });

  return { ok: true, status: nextStatus };
});
