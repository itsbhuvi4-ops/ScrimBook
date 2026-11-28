"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setTournamentStatus = exports.createBooking = exports.createTournament = exports.rejectHost = exports.approveHost = exports.applyForHost = exports.syncMyRole = exports.createPlayerProfile = void 0;
const https_1 = require("firebase-functions/v2/https");
const v2_1 = require("firebase-functions/v2");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const auth_1 = require("firebase-admin/auth");
(0, app_1.initializeApp)();
(0, v2_1.setGlobalOptions)({ region: 'asia-south1', maxInstances: 10 });
const db = (0, firestore_1.getFirestore)();
const auth = (0, auth_1.getAuth)();
function clean(value, max = 120) {
    if (typeof value !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Invalid text field.');
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > max) {
        throw new https_1.HttpsError('invalid-argument', `Text must be 1-${max} characters.`);
    }
    return trimmed;
}
function num(value, min, max, label, options = {}) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max || (options.integer && !Number.isInteger(n))) {
        throw new https_1.HttpsError('invalid-argument', `Invalid ${label}.`);
    }
    return n;
}
function requireUser(req) {
    if (!req.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Please sign in first.');
    }
    return req.auth.uid;
}
function requireAdmin(req) {
    const uid = requireUser(req);
    if (req.auth?.token.role !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Administrator access required.');
    }
    return uid;
}
function requireHost(req) {
    const uid = requireUser(req);
    const role = req.auth?.token.role;
    if (!role || !['host', 'admin'].includes(role)) {
        throw new https_1.HttpsError('permission-denied', 'Approved host access required.');
    }
    return uid;
}
exports.createPlayerProfile = (0, https_1.onCall)(async (req) => {
    const uid = requireUser(req);
    const name = clean(req.data?.displayName || req.auth?.token.name || req.auth?.token.email, 40);
    const ref = db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
        await ref.create({
            uid,
            email: req.auth?.token.email || '',
            displayName: name,
            role: 'player',
            createdAt: firestore_1.FieldValue.serverTimestamp()
        });
    }
    return { ok: true };
});
exports.syncMyRole = (0, https_1.onCall)(async (req) => {
    const uid = requireUser(req);
    const emails = (process.env.ADMIN_EMAILS || '')
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
    const email = (req.auth?.token.email || '').toLowerCase();
    if (!emails.includes(email)) {
        throw new https_1.HttpsError('permission-denied', 'This account is not on the configured administrator allow-list.');
    }
    await auth.setCustomUserClaims(uid, { role: 'admin' });
    await db.collection('users').doc(uid).set({
        uid,
        email,
        role: 'admin',
        displayName: req.auth?.token.name || email,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    }, { merge: true });
    return { ok: true, message: 'Admin role assigned. Sign out and sign in again.' };
});
exports.applyForHost = (0, https_1.onCall)(async (req) => {
    const uid = requireUser(req);
    const hostName = clean(req.data?.hostName, 50);
    const phone = clean(req.data?.phone, 20);
    const about = clean(req.data?.about, 1000);
    const user = await db.collection('users').doc(uid).get();
    const currentRole = user.data()?.role;
    if (user.exists && currentRole && ['host', 'admin'].includes(currentRole)) {
        throw new https_1.HttpsError('already-exists', 'Your account already has host access.');
    }
    const ref = db.collection('hostApplications').doc(uid);
    const existing = await ref.get();
    if (existing.exists && existing.data()?.status === 'pending') {
        throw new https_1.HttpsError('already-exists', 'You already have a pending application.');
    }
    await ref.set({
        uid,
        email: req.auth?.token.email || '',
        hostName,
        phone,
        about,
        status: 'pending',
        createdAt: firestore_1.FieldValue.serverTimestamp()
    });
    return { ok: true };
});
exports.approveHost = (0, https_1.onCall)(async (req) => {
    requireAdmin(req);
    const id = clean(req.data?.applicationId, 128);
    const ref = db.collection('hostApplications').doc(id);
    const targetUid = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || snap.data()?.status !== 'pending') {
            throw new https_1.HttpsError('not-found', 'Pending application not found.');
        }
        const app = snap.data();
        tx.update(ref, {
            status: 'approved',
            reviewedAt: firestore_1.FieldValue.serverTimestamp()
        });
        tx.set(db.collection('users').doc(app.uid), {
            uid: app.uid,
            email: app.email,
            displayName: app.hostName,
            role: 'host',
            hostName: app.hostName,
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        }, { merge: true });
        return app.uid;
    });
    await auth.setCustomUserClaims(targetUid, { role: 'host' });
    return { ok: true };
});
exports.rejectHost = (0, https_1.onCall)(async (req) => {
    requireAdmin(req);
    const id = clean(req.data?.applicationId, 128);
    const ref = db.collection('hostApplications').doc(id);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || snap.data()?.status !== 'pending') {
            throw new https_1.HttpsError('not-found', 'Pending application not found.');
        }
        tx.update(ref, {
            status: 'rejected',
            reviewedAt: firestore_1.FieldValue.serverTimestamp()
        });
    });
    return { ok: true };
});
exports.createTournament = (0, https_1.onCall)(async (req) => {
    const uid = requireHost(req);
    const d = req.data || {};
    const title = clean(d.title, 70);
    const game = clean(d.game, 30);
    if (!['PUBG Mobile', 'Free Fire'].includes(game)) {
        throw new https_1.HttpsError('invalid-argument', 'Unsupported game.');
    }
    const start = new Date(String(d.startAt || ''));
    if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
        throw new https_1.HttpsError('invalid-argument', 'Start time must be in the future.');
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
        hostName: user.data()?.hostName ||
            user.data()?.displayName ||
            req.auth?.token.name ||
            'Community host',
        bookedTeams: 0,
        status: 'open',
        createdAt: firestore_1.FieldValue.serverTimestamp()
    });
    return { ok: true, tournamentId: ref.id };
});
exports.createBooking = (0, https_1.onCall)(async (req) => {
    const uid = requireUser(req);
    const id = clean(req.data?.tournamentId, 128);
    const teamName = clean(req.data?.teamName, 40);
    const gameId = clean(req.data?.gameId, 40);
    const tRef = db.collection('tournaments').doc(id);
    const bRef = db.collection('bookings').doc();
    await db.runTransaction(async (tx) => {
        const tSnap = await tx.get(tRef);
        if (!tSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Tournament not found.');
        }
        const t = tSnap.data();
        if (t.status !== 'open' || t.bookedTeams >= t.maxTeams) {
            throw new https_1.HttpsError('failed-precondition', 'This tournament is full or closed.');
        }
        const dup = await tx.get(db
            .collection('bookings')
            .where('tournamentId', '==', id)
            .where('playerId', '==', uid)
            .where('status', 'in', ['confirmed', 'pending'])
            .limit(1));
        if (!dup.empty) {
            throw new https_1.HttpsError('already-exists', 'You already booked this tournament.');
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
            createdAt: firestore_1.FieldValue.serverTimestamp()
        });
        const count = t.bookedTeams + 1;
        tx.update(tRef, {
            bookedTeams: count,
            status: (count >= t.maxTeams ? 'full' : 'open'),
            updatedAt: firestore_1.FieldValue.serverTimestamp()
        });
    });
    return { ok: true, bookingId: bRef.id };
});
exports.setTournamentStatus = (0, https_1.onCall)(async (req) => {
    const uid = requireHost(req);
    const id = clean(req.data?.tournamentId, 128);
    const requestedStatus = clean(req.data?.status, 20);
    if (!['open', 'closed', 'cancelled'].includes(requestedStatus)) {
        throw new https_1.HttpsError('invalid-argument', 'Invalid tournament status.');
    }
    const ref = db.collection('tournaments').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('not-found', 'Tournament not found.');
    }
    const t = snap.data();
    if (req.auth?.token.role !== 'admin' && t.hostId !== uid) {
        throw new https_1.HttpsError('permission-denied', 'You can only manage your own tournaments.');
    }
    const nextStatus = requestedStatus === 'open' && t.bookedTeams >= t.maxTeams
        ? 'full'
        : requestedStatus;
    await ref.update({
        status: nextStatus,
        updatedAt: firestore_1.FieldValue.serverTimestamp()
    });
    return { ok: true, status: nextStatus };
});
//# sourceMappingURL=index.js.map