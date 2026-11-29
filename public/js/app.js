import { FIREBASE_CONFIG, USE_FIREBASE_EMULATORS } from './firebase-config.js';
import { $, $$, closeModal, dateFmt, esc, getErrorMessage, money, note, setNotice, showModal, withButtonLoading } from './utils.js';
let auth = null;
let db = null;
let functions = null;
let currentUser = null;
let userData = null;
let allTournaments = [];
let filter = 'All';
let activePage = 'home';
const configured = window.location.protocol !== 'file:' && Boolean(FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.includes('YOUR_'));
function call(name, data) {
    if (!functions) {
        throw new Error('Firebase is not configured. Add your Firebase web config first.');
    }
    return functions.httpsCallable(name)(data).then((res) => res.data);
}
async function syncUserProfileAndClaims(user) {
    if (!db)
        return;
    try {
        const snap = await db.collection('users').doc(user.uid).get();
        userData = snap.exists ? snap.data() : null;
        if (userData && ['host', 'admin'].includes(userData.role)) {
            const tokenRes = await user.getIdTokenResult();
            if (tokenRes.claims.role !== userData.role) {
                await user.getIdToken(true);
            }
        }
    }
    catch (err) {
        console.error('Failed to load user profile:', err);
    }
}
function renderAuth() {
    const authBtn = $('#authBtn');
    const userLabel = $('#userLabel');
    const adminNav = $('#adminNav');
    if (!configured) {
        if (authBtn)
            authBtn.textContent = 'Setup required';
        if (userLabel)
            userLabel.textContent = 'Preview mode';
        if (adminNav)
            adminNav.classList.add('hidden');
        return;
    }
    if (authBtn)
        authBtn.textContent = currentUser ? 'Logout' : 'Login';
    if (userLabel) {
        userLabel.textContent = currentUser ? currentUser.displayName || currentUser.email || '' : '';
    }
    if (adminNav) {
        adminNav.classList.toggle('hidden', !(userData && userData.role === 'admin'));
    }
}
function openAuth(mode = 'login') {
    if (!configured) {
        showModal('Firebase Setup Required', note('Add your Firebase Web App config in src/firebase-config.ts and run npm run build.'));
        return;
    }
    const isRegister = mode === 'register';
    showModal(isRegister ? 'Create player account' : 'Welcome back', `
      <div class="tabs">
        <button type="button" class="chip ${!isRegister ? 'active' : ''}" data-auth-mode="login">Login</button>
        <button type="button" class="chip ${isRegister ? 'active' : ''}" data-auth-mode="register">Register</button>
      </div>
      <form id="authForm">
        <div class="field">
          <label>Email</label>
          <input type="email" name="email" required autocomplete="email">
        </div>
        <div class="field" style="margin-top:12px">
          <label>Password</label>
          <input type="password" name="password" minlength="6" required autocomplete="${isRegister ? 'new-password' : 'current-password'}">
        </div>
        ${isRegister
        ? `<div class="field" style="margin-top:12px">
                 <label>Player / squad name</label>
                 <input name="displayName" maxlength="40" required>
               </div>`
        : ''}
        <div id="authError"></div>
        <button type="submit" class="primary" style="width:100%;margin-top:16px">
          ${isRegister ? 'Create account' : 'Login'}
        </button>
      </form>
      <p class="muted small">Use email and password. Your player profile is stored securely in Firebase.</p>
    `);
    $$('[data-auth-mode]').forEach((btn) => {
        btn.onclick = () => openAuth(btn.dataset.authMode === 'register' ? 'register' : 'login');
    });
    const form = $('#authForm');
    if (!form)
        return;
    form.onsubmit = async (e) => {
        e.preventDefault();
        if (!auth)
            return;
        const submitBtn = form.querySelector('button[type="submit"]');
        const formData = new FormData(form);
        const email = String(formData.get('email') || '').trim();
        const password = String(formData.get('password') || '');
        await withButtonLoading(submitBtn, isRegister ? 'Creating account...' : 'Logging in...', async () => {
            try {
                if (isRegister) {
                    const displayName = String(formData.get('displayName') || '').trim();
                    const cred = await auth.createUserWithEmailAndPassword(email, password);
                    await cred.user.updateProfile({ displayName });
                    await call('createPlayerProfile', { displayName });
                    await syncUserProfileAndClaims(cred.user);
                    renderAuth();
                }
                else {
                    await auth.signInWithEmailAndPassword(email, password);
                }
                closeModal();
            }
            catch (err) {
                setNotice($('#authError'), getErrorMessage(err), 'error');
            }
        });
    };
}
function loadPreview() {
    allTournaments = [
        {
            id: 'demo1',
            title: 'Night Owls Championship',
            game: 'PUBG Mobile',
            mode: 'Squad TPP',
            map: 'Erangel',
            entryFee: 50,
            prizePool: 1000,
            maxTeams: 25,
            bookedTeams: 12,
            playersPerTeam: 4,
            startAt: new Date(Date.now() + 86400000).toISOString(),
            status: 'open',
            hostName: 'ScrimBook Esports'
        },
        {
            id: 'demo2',
            title: 'Booyah Friday Clash',
            game: 'Free Fire',
            mode: 'Squad',
            map: 'Bermuda',
            entryFee: 30,
            prizePool: 600,
            maxTeams: 12,
            bookedTeams: 7,
            playersPerTeam: 4,
            startAt: new Date(Date.now() + 172800000).toISOString(),
            status: 'open',
            hostName: 'Community Host'
        }
    ];
    renderTournaments();
}
async function loadTournaments() {
    if (!db) {
        renderTournaments();
        return;
    }
    try {
        const snap = await db.collection('tournaments').orderBy('startAt').limit(100).get();
        allTournaments = snap.docs
            .map((doc) => ({ id: doc.id, ...doc.data() }))
            .filter((t) => ['open', 'full'].includes(t.status));
        renderTournaments();
    }
    catch (err) {
        console.error(err);
        const grid = $('#tournamentGrid');
        if (grid) {
            grid.innerHTML = `
        <div class="empty">
          Could not load tournaments. Check Firestore indexes and security rules.<br>
          ${esc(getErrorMessage(err))}
        </div>
      `;
        }
    }
}
function renderTournaments() {
    const list = allTournaments.filter((t) => filter === 'All' || t.game === filter);
    const statEl = $('#statTournaments');
    if (statEl) {
        statEl.textContent = String(list.filter((t) => t.status === 'open').length);
    }
    const grid = $('#tournamentGrid');
    if (!grid)
        return;
    if (!list.length) {
        grid.innerHTML =
            '<div class="empty">No scrims found for this filter. Check back soon or host your own tournament.</div>';
        return;
    }
    grid.innerHTML = list
        .map((t) => `
        <article class="card">
          <div class="cardtop">
            <span class="game">${esc(t.game || 'ESPORTS').toUpperCase()}</span>
            <span class="status ${t.status === 'full' ? 'full' : ''}">${esc(t.status || 'open')}</span>
          </div>
          <h3>${esc(t.title)}</h3>
          <div class="muted small">Hosted by ${esc(t.hostName || 'Community host')}</div>
          <div class="meta">
            <div><small>MODE / MAP</small><strong>${esc(t.mode || 'Squad')} · ${esc(t.map || 'TBA')}</strong></div>
            <div><small>START TIME</small><strong>${esc(dateFmt(t.startAt))}</strong></div>
            <div><small>ENTRY FEE</small><strong>${money(t.entryFee)}</strong></div>
            <div><small>PRIZE POOL</small><strong>${money(t.prizePool)}</strong></div>
            <div><small>TEAMS</small><strong>${Number(t.bookedTeams || 0)} / ${Number(t.maxTeams || 0)}</strong></div>
            <div><small>PER TEAM</small><strong>${Number(t.playersPerTeam || 4)} players</strong></div>
          </div>
          <div class="cardfoot">
            <span class="price">${t.status === 'full' ? 'SLOTS FULL' : `${money(t.entryFee)} entry`}</span>
            <button
              type="button"
              class="primary"
              data-book-id="${esc(t.id)}"
              ${t.status === 'full' ? 'disabled' : ''}
            >
              Book slot
            </button>
          </div>
        </article>
      `)
        .join('');
}
function bookTournament(id) {
    if (!currentUser) {
        openAuth('login');
        return;
    }
    const tournament = allTournaments.find((t) => t.id === id);
    if (!tournament)
        return;
    showModal('Book your team', `
      <p class="muted">${esc(tournament.title)} · ${money(tournament.entryFee)} entry fee</p>
      <form id="bookForm">
        <div class="field">
          <label>Team name</label>
          <input name="teamName" maxlength="40" required>
        </div>
        <div class="field" style="margin-top:12px">
          <label>In-game team / leader ID</label>
          <input name="gameId" maxlength="40" required>
        </div>
        <div id="bookError"></div>
        <button type="submit" class="primary" style="width:100%;margin-top:15px">Confirm booking</button>
      </form>
      <p class="muted small">
        Booking is confirmed only after the server accepts it. Payment instructions, if any, will be shown by the host.
      </p>
    `);
    const form = $('#bookForm');
    if (!form)
        return;
    form.onsubmit = async (e) => {
        e.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        const formData = new FormData(form);
        await withButtonLoading(submitBtn, 'Booking...', async () => {
            try {
                const res = await call('createBooking', {
                    tournamentId: id,
                    teamName: String(formData.get('teamName') || '').trim(),
                    gameId: String(formData.get('gameId') || '').trim()
                });
                setNotice($('#bookError'), `Booking confirmed. Booking ID: ${res.bookingId}`, 'ok');
                form.reset();
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Booked';
                }
                await loadTournaments();
            }
            catch (err) {
                setNotice($('#bookError'), getErrorMessage(err), 'error');
            }
        });
    };
}
async function renderMyBookings() {
    const root = $('#pageContent');
    if (!root || !db || !currentUser)
        return;
    root.innerHTML = '<h2>MY BOOKINGS</h2><div class="panel">Loading your bookings…</div>';
    try {
        const snap = await db
            .collection('bookings')
            .where('playerId', '==', currentUser.uid)
            .limit(50)
            .get();
        if (snap.empty) {
            root.innerHTML =
                '<h2>MY BOOKINGS</h2><div class="panel muted">You have no bookings yet. Explore scrims to reserve a slot.</div>';
            return;
        }
        const getMillis = (val) => {
            if (typeof val === 'object' && val !== null && val.toMillis) {
                return val.toMillis();
            }
            return 0;
        };
        const docs = snap.docs.sort((a, b) => getMillis(b.data().createdAt) - getMillis(a.data().createdAt));
        root.innerHTML =
            '<h2>MY BOOKINGS</h2><div class="panel">' +
                docs
                    .map((doc) => {
                    const b = doc.data();
                    const createdRaw = b.createdAt;
                    const created = typeof createdRaw === 'object' && createdRaw !== null && createdRaw.toDate
                        ? createdRaw.toDate()
                        : createdRaw;
                    return `
            <div class="rowitem">
              <div>
                <strong>${esc(b.tournamentTitle || 'Tournament booking')}</strong>
                <div class="muted small">${esc(b.teamName)} · ${esc(b.status)} · ${esc(dateFmt(created))}</div>
              </div>
              <span class="status">${esc(b.status)}</span>
            </div>
          `;
                })
                    .join('') +
                '</div>';
    }
    catch (err) {
        root.innerHTML = `<div class="panel">${note(getErrorMessage(err), 'error')}</div>`;
    }
}
function renderHost() {
    const root = $('#pageContent');
    if (!root)
        return;
    const approved = Boolean(userData && (userData.role === 'host' || userData.role === 'admin'));
    root.innerHTML = `
    <div class="sectionhead">
      <div>
        <div class="eyebrow">Build your lobby</div>
        <h2>HOST DASHBOARD</h2>
        <p class="muted">Create and manage competitive rooms for your community.</p>
      </div>
    </div>
    ${approved
        ? `
          <div class="panel">
            <h3>Create a tournament</h3>
            <form id="createTournament" class="formgrid">
              <div class="field">
                <label>Tournament name</label>
                <input name="title" maxlength="70" required>
              </div>
              <div class="field">
                <label>Game</label>
                <select name="game">
                  <option>PUBG Mobile</option>
                  <option>Free Fire</option>
                </select>
              </div>
              <div class="field">
                <label>Mode</label>
                <select name="mode">
                  <option>Squad TPP</option>
                  <option>Squad FPP</option>
                  <option>Duo</option>
                  <option>Solo</option>
                </select>
              </div>
              <div class="field">
                <label>Map</label>
                <input name="map" value="Erangel" required>
              </div>
              <div class="field">
                <label>Entry fee (₹)</label>
                <input name="entryFee" type="number" min="0" max="100000" value="0" required>
              </div>
              <div class="field">
                <label>Prize pool (₹)</label>
                <input name="prizePool" type="number" min="0" max="10000000" value="0" required>
              </div>
              <div class="field">
                <label>Maximum teams</label>
                <input name="maxTeams" type="number" min="2" max="100" value="25" required>
              </div>
              <div class="field">
                <label>Players per team</label>
                <select name="playersPerTeam">
                  <option value="4">4</option>
                  <option value="2">2</option>
                  <option value="1">1</option>
                </select>
              </div>
              <div class="field full">
                <label>Start date and time</label>
                <input name="startAt" type="datetime-local" required>
              </div>
              <div class="field full">
                <label>Rules / notes</label>
                <textarea name="rules" rows="3" maxlength="2000"></textarea>
              </div>
              <div class="field full">
                <div id="createError"></div>
                <button type="submit" class="primary">Publish tournament</button>
              </div>
            </form>
          </div>
        `
        : `
          <div class="panel">
            <h3>Become a host</h3>
            <p class="muted">
              Submit your host application. An administrator must approve it before you can publish tournaments.
            </p>
            <form id="hostApply" class="formgrid">
              <div class="field">
                <label>Display / organization name</label>
                <input name="hostName" maxlength="50" required>
              </div>
              <div class="field">
                <label>Contact number</label>
                <input name="phone" maxlength="20" required>
              </div>
              <div class="field full">
                <label>Why do you want to host?</label>
                <textarea name="about" rows="3" maxlength="1000" required></textarea>
              </div>
              <div class="field full">
                <div id="hostError"></div>
                <button type="submit" class="primary">Submit host application</button>
              </div>
            </form>
          </div>
        `}
  `;
    if (approved) {
        const form = $('#createTournament');
        if (!form)
            return;
        form.onsubmit = async (e) => {
            e.preventDefault();
            const submitBtn = form.querySelector('button[type="submit"]');
            const formData = new FormData(form);
            await withButtonLoading(submitBtn, 'Publishing...', async () => {
                try {
                    const startAt = new Date(String(formData.get('startAt') || ''));
                    if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
                        throw new Error('Choose a future start time.');
                    }
                    await call('createTournament', {
                        title: String(formData.get('title') || '').trim(),
                        game: String(formData.get('game') || ''),
                        mode: String(formData.get('mode') || ''),
                        map: String(formData.get('map') || '').trim(),
                        entryFee: Number(formData.get('entryFee')),
                        prizePool: Number(formData.get('prizePool')),
                        maxTeams: Number(formData.get('maxTeams')),
                        playersPerTeam: Number(formData.get('playersPerTeam')),
                        startAt: startAt.toISOString(),
                        rules: String(formData.get('rules') || '')
                    });
                    setNotice($('#createError'), 'Tournament published successfully.', 'ok');
                    form.reset();
                    await loadTournaments();
                }
                catch (err) {
                    setNotice($('#createError'), getErrorMessage(err), 'error');
                }
            });
        };
    }
    else {
        const form = $('#hostApply');
        if (!form)
            return;
        form.onsubmit = async (e) => {
            e.preventDefault();
            const submitBtn = form.querySelector('button[type="submit"]');
            const formData = new FormData(form);
            await withButtonLoading(submitBtn, 'Submitting...', async () => {
                try {
                    await call('applyForHost', {
                        hostName: String(formData.get('hostName') || '').trim(),
                        phone: String(formData.get('phone') || '').trim(),
                        about: String(formData.get('about') || '').trim()
                    });
                    setNotice($('#hostError'), 'Application submitted. You will be notified after review.', 'ok');
                    form.reset();
                }
                catch (err) {
                    setNotice($('#hostError'), getErrorMessage(err), 'error');
                }
            });
        };
    }
}
async function renderAdmin() {
    const root = $('#pageContent');
    if (!root || !db)
        return;
    if (!userData || userData.role !== 'admin') {
        root.innerHTML = '<div class="panel">Administrator access only.</div>';
        return;
    }
    root.innerHTML = '<h2>ADMIN CONTROL CENTER</h2><div class="panel">Loading host applications and tournaments…</div>';
    try {
        const [apps, tournaments] = await Promise.all([
            db.collection('hostApplications').where('status', '==', 'pending').limit(50).get(),
            db.collection('tournaments').orderBy('createdAt', 'desc').limit(50).get()
        ]);
        root.innerHTML = `
      <h2>ADMIN CONTROL CENTER</h2>
      <h3>Pending host applications (${apps.size})</h3>
      <div class="panel">
        ${apps.empty
            ? '<span class="muted">No pending applications.</span>'
            : apps.docs
                .map((doc) => {
                const a = doc.data();
                return `
                    <div class="rowitem">
                      <div>
                        <strong>${esc(a.hostName)}</strong>
                        <div class="muted small">
                          ${esc(a.email)} · ${esc(a.phone)}<br>${esc(a.about)}
                        </div>
                      </div>
                      <div class="row-actions">
                        <button type="button" class="primary" data-approve-id="${esc(doc.id)}">Approve</button>
                        <button type="button" class="danger" data-reject-id="${esc(doc.id)}">Reject</button>
                      </div>
                    </div>
                  `;
            })
                .join('')}
      </div>
      <h3>Tournaments (${tournaments.size})</h3>
      <div class="panel">
        ${tournaments.empty
            ? '<span class="muted">No tournaments created yet.</span>'
            : tournaments.docs
                .map((doc) => {
                const t = doc.data();
                const isClosed = ['closed', 'cancelled'].includes(t.status);
                return `
                    <div class="rowitem">
                      <div>
                        <strong>${esc(t.title)}</strong>
                        <div class="muted small">
                          ${esc(t.game)} · ${esc(t.status)} · ${Number(t.bookedTeams || 0)}/${Number(t.maxTeams || 0)}
                        </div>
                      </div>
                      <div class="row-actions">
                        ${isClosed
                    ? `<button type="button" class="secondary" data-reopen-id="${esc(doc.id)}">Reopen</button>`
                    : `<button type="button" class="danger" data-close-id="${esc(doc.id)}">Close</button>`}
                      </div>
                    </div>
                  `;
            })
                .join('')}
      </div>
    `;
    }
    catch (err) {
        root.innerHTML = note(getErrorMessage(err), 'error');
    }
}
function navigate(page) {
    activePage = page;
    $('#homePage')?.classList.toggle('hidden', page !== 'home');
    $('#appPage')?.classList.toggle('hidden', page === 'home');
    $$('[data-page]').forEach((btn) => btn.classList.toggle('active', btn.dataset.page === page));
    if (page === 'home')
        return;
    if (!currentUser) {
        const root = $('#pageContent');
        if (root) {
            root.innerHTML = `
        <div class="panel">
          <h2>Login required</h2>
          <p class="muted">Sign in to access this section.</p>
          <button type="button" class="primary" id="loginPromptBtn">Login / Register</button>
        </div>
      `;
            const loginPromptBtn = $('#loginPromptBtn');
            if (loginPromptBtn)
                loginPromptBtn.onclick = () => openAuth('login');
        }
        return;
    }
    if (page === 'mybookings')
        void renderMyBookings();
    if (page === 'host')
        renderHost();
    if (page === 'admin')
        void renderAdmin();
}
function bindEvents() {
    const modalClose = $('#modalClose');
    if (modalClose)
        modalClose.onclick = closeModal;
    $('#modal')?.addEventListener('click', (e) => {
        if (e.target?.id === 'modal')
            closeModal();
    });
    const brand = $('.brand');
    if (brand)
        brand.onclick = () => navigate('home');
    $$('[data-filter]').forEach((btn) => {
        btn.onclick = () => {
            $$('[data-filter]').forEach((x) => x.classList.toggle('active', x === btn));
            filter = btn.dataset.filter || 'All';
            renderTournaments();
        };
    });
    $$('[data-page]').forEach((btn) => {
        btn.onclick = () => navigate(btn.dataset.page || 'home');
    });
    const exploreBtn = $('#exploreBtn');
    if (exploreBtn) {
        exploreBtn.onclick = () => {
            $('#tournaments')?.scrollIntoView({ behavior: 'smooth' });
        };
    }
    const hostCta = $('#hostCta');
    const heroHost = $('#heroHost');
    if (hostCta)
        hostCta.onclick = () => navigate('host');
    if (heroHost)
        heroHost.onclick = () => navigate('host');
    const authBtn = $('#authBtn');
    if (authBtn) {
        authBtn.onclick = () => (currentUser ? void auth?.signOut() : openAuth('login'));
    }
    const menuBtn = $('#menuBtn');
    if (menuBtn) {
        menuBtn.onclick = () => {
            const isAdmin = Boolean(userData && userData.role === 'admin');
            showModal('Navigation', `
          <div class="actions" style="flex-direction:column">
            <button type="button" class="secondary" data-mobile-nav="home">Explore</button>
            <button type="button" class="secondary" data-mobile-nav="mybookings">My bookings</button>
            <button type="button" class="secondary" data-mobile-nav="host">Host</button>
            ${isAdmin ? '<button type="button" class="secondary" data-mobile-nav="admin">Admin</button>' : ''}
          </div>
        `);
            $$('[data-mobile-nav]').forEach((btn) => {
                btn.onclick = () => {
                    closeModal();
                    navigate(btn.dataset.mobileNav || 'home');
                };
            });
        };
    }
    $('#tournamentGrid')?.addEventListener('click', (e) => {
        const btn = e.target?.closest('[data-book-id]');
        if (btn && !btn.disabled && btn.dataset.bookId) {
            bookTournament(btn.dataset.bookId);
        }
    });
    $('#pageContent')?.addEventListener('click', async (e) => {
        const target = e.target;
        if (!target)
            return;
        const approveBtn = target.closest('[data-approve-id]');
        if (approveBtn?.dataset.approveId) {
            await withButtonLoading(approveBtn, 'Approving...', async () => {
                try {
                    await call('approveHost', { applicationId: approveBtn.dataset.approveId });
                    await renderAdmin();
                }
                catch (err) {
                    alert(getErrorMessage(err));
                }
            });
            return;
        }
        const rejectBtn = target.closest('[data-reject-id]');
        if (rejectBtn?.dataset.rejectId) {
            if (!confirm('Reject this host application?'))
                return;
            await withButtonLoading(rejectBtn, 'Rejecting...', async () => {
                try {
                    await call('rejectHost', { applicationId: rejectBtn.dataset.rejectId });
                    await renderAdmin();
                }
                catch (err) {
                    alert(getErrorMessage(err));
                }
            });
            return;
        }
        const closeBtn = target.closest('[data-close-id]');
        if (closeBtn?.dataset.closeId) {
            if (!confirm('Close this tournament?'))
                return;
            await withButtonLoading(closeBtn, 'Closing...', async () => {
                try {
                    await call('setTournamentStatus', {
                        tournamentId: closeBtn.dataset.closeId,
                        status: 'closed'
                    });
                    await renderAdmin();
                    await loadTournaments();
                }
                catch (err) {
                    alert(getErrorMessage(err));
                }
            });
            return;
        }
        const reopenBtn = target.closest('[data-reopen-id]');
        if (reopenBtn?.dataset.reopenId) {
            await withButtonLoading(reopenBtn, 'Reopening...', async () => {
                try {
                    await call('setTournamentStatus', {
                        tournamentId: reopenBtn.dataset.reopenId,
                        status: 'open'
                    });
                    await renderAdmin();
                    await loadTournaments();
                }
                catch (err) {
                    alert(getErrorMessage(err));
                }
            });
        }
    });
}
function initFirebase() {
    if (!configured || !window.firebase) {
        renderAuth();
        loadPreview();
        return;
    }
    try {
        const firebaseApp = USE_FIREBASE_EMULATORS
            ? window.firebase.initializeApp(FIREBASE_CONFIG, 'scrimbook-emulator')
            : window.firebase.initializeApp(FIREBASE_CONFIG);
        const authClient = firebaseApp.auth();
        const firestoreClient = firebaseApp.firestore();
        const functionsClient = firebaseApp.functions('asia-south1');
        if (USE_FIREBASE_EMULATORS) {
            authClient.useEmulator('http://127.0.0.1:9099');
            firestoreClient.useEmulator('127.0.0.1', 8080);
            functionsClient.useEmulator('127.0.0.1', 5001);
            console.info('Using local Firebase emulators.');
        }
        auth = authClient;
        db = firestoreClient;
        functions = functionsClient;
        authClient.onAuthStateChanged(async (user) => {
            currentUser = user;
            userData = null;
            if (user) {
                await syncUserProfileAndClaims(user);
            }
            renderAuth();
            await loadTournaments();
            if (activePage !== 'home') {
                navigate(activePage);
            }
        });
    }
    catch (err) {
        console.error('Firebase initialization failed:', err);
        loadPreview();
    }
}
const yearEl = $('#year');
if (yearEl)
    yearEl.textContent = String(new Date().getFullYear());
bindEvents();
initFirebase();
