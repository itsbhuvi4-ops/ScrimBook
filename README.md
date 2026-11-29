# ScrimBook — Firebase full-stack starter

A responsive esports scrim booking site for PUBG Mobile and Free Fire. The project includes a browser frontend, Firebase Authentication, Firestore data model, callable Cloud Functions, Firestore security rules, and Firebase Hosting configuration.

## Included functionality

- Responsive tournament discovery with game filters.
- Email/password player registration and login.
- Player booking flow and booking history.
- Host application and administrator approval.
- Approved hosts can publish tournaments.
- Admin can review host applications and close tournaments.
- Server-side booking transaction prevents overbooking and duplicate player bookings.
- Firestore client writes are denied; sensitive changes go through callable Cloud Functions.

## Important before deployment

The project is configured for Firebase project `tnscrims-9950c`; the `ScrimBook` Web App has been registered and its public Web App config is included. This is not yet a live Firebase deployment. No payment gateway is connected; booking currently records a confirmed reservation but does not collect money. Do not advertise paid entry until a real payment provider and server-side payment verification are integrated.

## 1. Firebase setup

1. In Firebase Console, enable **Authentication → Sign-in method → Email/Password**.
2. The project has a default Cloud Firestore database. Deploy the repository's Firestore rules and indexes with the project configuration below.
3. Install Node.js 20+ and Firebase CLI: `npm install -g firebase-tools`.
4. In PowerShell, from this folder, install dependencies and select the existing Firebase project:

```powershell
npm install
npm --prefix functions install
Copy-Item .firebaserc.example .firebaserc
firebase login
firebase use tnscrims-9950c
```

The example Firebase CLI configuration already targets `tnscrims-9950c`. The web app config is in `src/firebase-config.ts`; `npm run build` compiles it to `public/js/firebase-config.js`.

Create `functions/.env` (this file is ignored by Git) with the administrator allow-list:

```env
ADMIN_EMAILS=admin@example.com
```

Use comma-separated email addresses if you need more than one administrator. Firebase loads this environment file for Functions during deployment/emulation. The `syncMyRole` callable checks this allow-list; it will not grant admin to arbitrary users.

## 2. Deploy

```powershell
npm run deploy
```

This builds the frontend and Cloud Functions, then deploys Firestore rules, Cloud Functions, and Hosting. Cloud Functions deployment may require the Blaze billing plan and enabled billing. Follow Firebase's prompts and review costs before enabling billing.

## 3. First administrator

1. Register in the website using an email included in the server-side `ADMIN_EMAILS` allow-list.
2. While signed in as that account, open the browser developer console on your deployed site and run: `firebase.functions("asia-south1").httpsCallable("syncMyRole")().then(console.log).catch(console.error)` (the Firebase compat SDK is exposed as `firebase`). The callable verifies the authenticated email against the server-side allow-list.
3. Sign out and sign in again so the refreshed ID token contains the admin role.

Do not put admin credentials or service-account keys in browser code or commit them to source control.

## 4. Local preview

Serve the app over HTTP for local preview because `public/index.html` loads JavaScript modules. For a local Firebase preview, start the configured Auth, Firestore, Functions, and Hosting emulators:

```powershell
npm run serve
```

Open `http://127.0.0.1:5000`. On `localhost`, `127.0.0.1`, and `[::1]`, the app connects Auth, Firestore, and Functions to their local emulators by default. To deliberately connect a local browser to the live Firebase project, add `?firebaseEmulator=0` to the URL.

## Collections

- `users/{uid}` — player/host/admin profile and role.
- `hostApplications/{uid}` — host applications and review status.
- `tournaments/{tournamentId}` — tournament metadata and capacity.
- `bookings/{bookingId}` — confirmed booking records.

## Current limitations / production checklist

- **Payments:** no payment provider integration; entry fees are display/record fields only. Add Razorpay/Stripe (or a locally supported provider), verify payment signatures on the server, and only then confirm paid bookings.
- **Admin bootstrap:** deploy with a server-side `ADMIN_EMAILS` environment variable and invoke `syncMyRole` for the allow-listed account. Keep the allow-list restricted.
- **Email/phone verification:** configure Firebase email verification and abuse protections before public launch.
- **Room credentials/results:** not included in this first complete build; add a host-only room publication workflow and booking-owner-only room read endpoint before using it for live matches.
- **Testing:** test auth, role transitions, booking concurrency, Firestore indexes, and rules in the Firebase Emulator Suite before accepting real users or payments.

Never expose room passwords, private player data, admin credentials, or payment secrets in public documents.
