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

This is a Firebase-ready project, not a live Firebase deployment. You must create your own Firebase project and add its web configuration. No payment gateway is connected; booking currently records a confirmed reservation but does not collect money. Do not advertise paid entry until a real payment provider and server-side payment verification are integrated.

## 1. Create Firebase project

1. Open https://console.firebase.google.com and create a project.
2. Add a Web App and copy its Firebase config.
3. Enable **Authentication → Sign-in method → Email/Password**.
4. Create a **Cloud Firestore** database in production mode.
5. In `src/firebase-config.ts`, replace all `YOUR_...` values with your Web App config, then run `npm run build` (which compiles TypeScript for both the frontend and Cloud Functions).
6. Install Node.js 20+ and Firebase CLI: `npm install -g firebase-tools`.

## 2. Configure project and admin

In PowerShell, from this folder:

```powershell
npm install
cd functions
npm install
cd ..
 Copy-Item .firebaserc.example .firebaserc
```

Edit `.firebaserc` and replace `YOUR_FIREBASE_PROJECT_ID` with your project ID. Then sign in and select the project:

```powershell
firebase login
firebase use YOUR_FIREBASE_PROJECT_ID
```

Create `functions/.env` (this file is ignored by Git) with the administrator allow-list:

```env
ADMIN_EMAILS=admin@example.com
```

Use comma-separated email addresses if you need more than one administrator. Firebase loads this environment file for Functions during deployment/emulation. The `syncMyRole` callable checks this allow-list; it will not grant admin to arbitrary users.

## 3. Deploy

```powershell
firebase deploy
```

This deploys Firestore rules, Cloud Functions, and Hosting. Cloud Functions deployment may require the Blaze billing plan and enabled billing. Follow Firebase's prompts and review costs before enabling billing.

## 4. First administrator

1. Register in the website using an email included in the server-side `ADMIN_EMAILS` allow-list.
2. While signed in as that account, open the browser developer console on your deployed site and run: `firebase.functions("asia-south1").httpsCallable("syncMyRole")().then(console.log).catch(console.error)` (the Firebase compat SDK is exposed as `firebase`). The callable verifies the authenticated email against the server-side allow-list.
3. Sign out and sign in again so the refreshed ID token contains the admin role.

Do not put admin credentials or service-account keys in browser code or commit them to source control.

## 5. Local preview

You can open `index.html` directly to view the layout, but Firebase features require the web config and deployed backend. For local hosting, use:

```powershell
firebase emulators:start
```

Configure the Firebase Emulator Suite if you want a fully isolated local development environment.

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
