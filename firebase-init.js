// firebase-init.js - module to initialize Firebase and manage auth/listeners
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut as firebaseSignOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, onSnapshot, addDoc, serverTimestamp, setLogLevel, getDocs, setDoc, doc, getDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

function firebaseReady() {
    return !!(window.db && window.auth);
}

// Dispatch auth change events for other modules
function dispatchAuthChange(user) {
    try {
        const detail = user ? { uid: user.uid, displayName: user.displayName, email: user.email, photoURL: user.photoURL } : null;
        window.dispatchEvent(new CustomEvent('firebase-auth-changed', { detail }));
    } catch (e) { console.warn('dispatchAuthChange failed', e); }
}

// Local storage helpers
const LOCAL_KEY = 'ullas_local_workouts';
function saveLocalWorkout(entry) {
    try {
        const arr = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
        arr.push(entry);
        localStorage.setItem(LOCAL_KEY, JSON.stringify(arr));
        window.dispatchEvent(new CustomEvent('local-workout-added', { detail: entry }));
    } catch (e) { console.warn('saveLocalWorkout failed:', e); }
}

function readLocalWorkouts() {
    try {
        return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
    } catch (e) { console.warn('readLocalWorkouts failed:', e); return []; }
}

// Compute aggregates from localStorage and render to UI
function computeAggregatesFromLocal() {
    try {
        const arr = readLocalWorkouts();
        let totalWorkouts = 0, totalMinutes = 0, totalCalories = 0;
        const counts = {}; // will map name -> { count, calories, entries: [] }
        arr.forEach(d => {
            totalWorkouts += 1;
            totalMinutes += Number(d.durationMinutes || 0);
            totalCalories += Number(d.caloriesBurnt || 0);
            const n = (d.name || 'anonymous').toString();
            if (!counts[n]) counts[n] = { count: 0, calories: 0, entries: [] };
            counts[n].count += 1;
            counts[n].calories += Number(d.caloriesBurnt || 0);
            // push entry (keep recent entries first)
            counts[n].entries.unshift({ activity: d.activity, calories: Number(d.caloriesBurnt || 0), duration: Number(d.durationMinutes || 0), timestamp: d.timestamp || new Date().toISOString() });
            // keep only latest 5 entries per user
            if (counts[n].entries.length > 5) counts[n].entries.length = 5;
        });
        const workoutsEl = document.getElementById('stat-workouts-value');
        const minutesEl = document.getElementById('stat-minutes-value');
        const caloriesEl = document.getElementById('stat-calories-value');
        const progressEl = document.getElementById('stat-progress-value');
        if (workoutsEl) workoutsEl.textContent = totalWorkouts;
        if (minutesEl) minutesEl.textContent = Math.round(totalMinutes);
        if (caloriesEl) caloriesEl.textContent = Math.round(totalCalories);
        if (progressEl) progressEl.textContent = Math.min(100, Math.round(totalWorkouts / 10 * 100)) + '%';
            renderUserAggregates(counts);
    } catch (e) { console.warn('computeAggregatesFromLocal failed:', e); }
}

// Exposed calculation + logging function (used by form)
window.calculateAndLogCalories = async function(event) {
    event.preventDefault();
    const form = event.target;
    const activity = form.activity.value;
    const durationMinutes = parseFloat(form.duration_minutes.value);
    const weightKg = parseFloat(form.weight_kg.value);

    if (durationMinutes <= 0 || weightKg <= 0 || !activity) {
        alertBox("Input Error", "Please ensure all fields are filled with valid positive numbers.");
        return;
    }

    const MET_VALUES = window.__MET_VALUES || { running:8.0, cycling:7.5, weight_training:3.5, yoga:2.5, walking:3.0 };
    const caloriesBurnt = Math.round(MET_VALUES[activity] * weightKg * (durationMinutes/60));

    const name = (form.user_name && form.user_name.value) ? form.user_name.value.trim() : 'anonymous';
    const localEntry = {
        name,
        activity,
        durationMinutes,
        weightKg,
        caloriesBurnt,
        timestamp: new Date().toISOString(),
        local: true
    };

    // Always save locally first so UI works offline
    saveLocalWorkout(localEntry);

    // If Firebase is available, attempt to write to Firestore too
    if (firebaseReady()) {
        try {
            const userId = window.userId;
            if (!userId) { alertBox('Authentication Error', 'Please wait for user authentication before logging a workout.'); return; }
            const logsCollectionRef = collection(window.db, `artifacts/${appId}/users/${userId}/workout_logs`);
            await addDoc(logsCollectionRef, { activity, durationMinutes, weightKg, caloriesBurnt, timestamp: serverTimestamp() });

            const pubRef = collection(window.db, `artifacts/${appId}/public_searches`);
            await addDoc(pubRef, { name, activity, durationMinutes, weightKg, caloriesBurnt, timestamp: serverTimestamp() });

            alertBox('Success!', `Logged ${caloriesBurnt} kCal burnt for ${activity}! (saved remotely)`);
            form.reset();
            return;
        } catch (e) {
            console.error('Error writing to Firestore:', e);
            alertBox('Partial Save', 'Saved locally but failed to write to remote DB.');
            form.reset();
            return;
        }
    }

    // Firebase not ready -> local-only
    alertBox('Saved', `Estimated ${caloriesBurnt} kCal burnt for ${activity}.`);
    form.reset();
};

// Listen for local writes to update UI
window.addEventListener('local-workout-added', () => computeAggregatesFromLocal());
document.addEventListener('DOMContentLoaded', computeAggregatesFromLocal);

// Listen to Firestore public_searches for global stats when connected
function setupRealtimeStatsListener() {
    if (!firebaseReady()) {
        // Show local aggregates if not connected
        computeAggregatesFromLocal();
        return;
    }
    try {
        const pubRef = collection(window.db, `artifacts/${appId}/public_searches`);
        onSnapshot(pubRef, (snapshot) => {
            let totalWorkouts = 0, totalMinutes = 0, totalCalories = 0;
            const counts = {}; // map name -> { count, calories, entries }
            snapshot.forEach((doc) => {
                const d = doc.data();
                totalWorkouts += 1;
                const cals = Number(d.caloriesBurnt || 0);
                totalCalories += cals;
                if (d.durationMinutes) totalMinutes += Number(d.durationMinutes || 0);
                const n = (d.name || 'anonymous').toString();
                if (!counts[n]) counts[n] = { count: 0, calories: 0, entries: [] };
                counts[n].count += 1;
                counts[n].calories += cals;
                // push entry with timestamp (keep most recent first)
                const ts = (d.timestamp && d.timestamp.toDate) ? d.timestamp.toDate().toISOString() : (d.timestamp || new Date().toISOString());
                counts[n].entries.unshift({ activity: d.activity, calories: cals, duration: Number(d.durationMinutes || 0), timestamp: ts });
                if (counts[n].entries.length > 5) counts[n].entries.length = 5;
            });
            const workoutsEl = document.getElementById('stat-workouts-value');
            const minutesEl = document.getElementById('stat-minutes-value');
            const caloriesEl = document.getElementById('stat-calories-value');
            const progressEl = document.getElementById('stat-progress-value');
            if (workoutsEl) workoutsEl.textContent = totalWorkouts;
            if (minutesEl) minutesEl.textContent = Math.round(totalMinutes);
            if (caloriesEl) caloriesEl.textContent = Math.round(totalCalories);
            if (progressEl) progressEl.textContent = Math.min(100, Math.round(totalWorkouts / 10 * 100)) + '%';
            renderUserAggregates(counts);
        }, (err) => {
            console.warn('Error listening to public_searches:', err);
            alertBox('Real-time Error', 'Failed to load tracker stats. Falling back to local data.');
            computeAggregatesFromLocal();
        });
    } catch (e) { console.warn('Failed to attach public_searches listener:', e); computeAggregatesFromLocal(); }
}

function renderUserAggregates(counts) {
    try {
        const container = document.getElementById('user-aggregates-list');
        if (!container) return;
        // counts: { name: {count, calories} }
        const entries = Object.keys(counts).sort((a,b) => (counts[b].count || 0) - (counts[a].count || 0));
        if (entries.length === 0) { container.innerHTML = '<p class="text-gray-400">No data yet.</p>'; return; }
        const uniqueCount = entries.length;
        let html = `<div class="mb-2 text-accent-gold font-bold">${uniqueCount} people have searched/logged calories</div>`;
        html += entries.map(name => {
            const c = counts[name] || { count: 0, calories: 0, entries: [] };
            const list = (c.entries || []).map(e => {
                // format timestamp
                let ts = e.timestamp || '';
                try { ts = new Date(ts).toLocaleString(); } catch (err) { /* leave as-is */ }
                return `<div class="flex justify-between items-center pl-4 py-1">
                            <div class="text-sm text-gray-200">${e.activity} — ${e.duration} min</div>
                            <div class="text-sm text-gray-400">${Math.round(e.calories)} kCal · <span class="text-xs text-gray-500">${ts}</span></div>
                        </div>`;
            }).join('');
            return `
            <div class="mb-3">
                <div class="flex justify-between items-center">
                    <div class="font-semibold text-white">${name}</div>
                    <div class="text-sm text-gray-300">${c.count} searches • ${Math.round(c.calories)} kCal</div>
                </div>
                <div class="mt-2 border-l border-gray-600 pl-3">
                    ${list}
                </div>
            </div>
        `;
        }).join('');
        container.innerHTML = html;
    } catch (e) { console.warn('renderUserAggregates failed:', e); }
}

window.initFirebaseFromObject = async function(firebaseConfigObj, initialAuthToken = null) {
    if (!firebaseConfigObj || typeof firebaseConfigObj !== 'object' || Object.keys(firebaseConfigObj).length === 0) {
        console.error('Invalid firebaseConfig object provided to initFirebaseFromObject.');
        updateDbStatus('error', 'Invalid config');
        return;
    }
    try {
        const app = initializeApp(firebaseConfigObj);
        window.db = getFirestore(app);
        window.auth = getAuth(app);
        setLogLevel('Debug');
        updateDbStatus('connecting', 'Initializing');
        try {
            if (initialAuthToken) await signInWithCustomToken(window.auth, initialAuthToken);
            else await signInAnonymously(window.auth);
            window.userId = window.auth.currentUser ? window.auth.currentUser.uid : null;
            console.log('Firebase initial authentication done. User ID:', window.userId);
            updateDbStatus('connected', 'Connected');
            // Listen for auth state changes
            onAuthStateChanged(window.auth, (user) => {
                if (user) {
                    window.userId = user.uid;
                    window.userProfile = { displayName: user.displayName, email: user.email, photoURL: user.photoURL };
                    console.log('Auth changed: signed in as', user.email);
                    dispatchAuthChange(user);
                    setupRealtimeStatsListener();
                } else {
                    window.userId = null;
                    window.userProfile = null;
                    console.log('Auth changed: signed out');
                    dispatchAuthChange(null);
                    // fallback to local aggregates
                    computeAggregatesFromLocal();
                }
            });
        } catch (authErr) {
            console.error('Authentication error during init:', authErr);
            updateDbStatus('error', 'Auth failed');
        }
    } catch (err) {
        console.error('Failed to initialize Firebase:', err);
        updateDbStatus('error', 'Init failed');
    }
};

// Save user profile to Firestore (under artifacts/{appId}/users/{uid}/profile)
window.saveUserProfile = async function(profileObj) {
    if (!firebaseReady()) throw new Error('Firebase not initialized');
    if (!window.userId) throw new Error('User not authenticated');
    try {
        const refPath = `artifacts/${appId}/users/${window.userId}/profile`;
        const docRef = doc(window.db, refPath);
        await setDoc(docRef, Object.assign({}, profileObj, { updatedAt: serverTimestamp() }), { merge: true });
        return { ok: true };
    } catch (e) {
        console.error('saveUserProfile failed:', e);
        throw e;
    }
};

// Read user profile from Firestore (returns object or null)
window.getUserProfile = async function() {
    if (!firebaseReady()) return null;
    if (!window.userId) return null;
    try {
        const refPath = `artifacts/${appId}/users/${window.userId}/profile`;
        const docRef = doc(window.db, refPath);
        const snap = await getDoc(docRef);
        if (snap && snap.exists()) return snap.data();
        return null;
    } catch (e) {
        console.error('getUserProfile failed:', e);
        return null;
    }
};

// Google Sign-in helper
window.signInWithGoogle = async function() {
    try {
        if (!window.auth) throw new Error('Firebase not initialized');
        const provider = new GoogleAuthProvider();
        provider.addScope('email');
        // Request additional scopes to access People API (requires OAuth client config in Google Cloud and enabling People API)
        // Scopes below request access to birthdays and genders; users must consent.
        provider.addScope('https://www.googleapis.com/auth/user.birthday.read');
        provider.addScope('https://www.googleapis.com/auth/user.gender.read');
        provider.addScope('https://www.googleapis.com/auth/userinfo.profile');

        let result = null;
        let user = null;
        try {
            result = await signInWithPopup(window.auth, provider);
            user = result.user;
        } catch (popupErr) {
            // If popup blocked or not allowed, fall back to redirect sign-in
            console.warn('Popup sign-in failed, attempting redirect fallback:', popupErr);
            try {
                await signInWithRedirect(window.auth, provider);
                // Redirect will navigate away; after redirect, onAuthStateChanged will handle the user.
                return null;
            } catch (redirErr) {
                console.error('Redirect sign-in also failed:', redirErr);
                throw popupErr;
            }
        }
        window.userId = user.uid;
        window.userProfile = { displayName: user.displayName, email: user.email, photoURL: user.photoURL };

        // Try to extract OAuth access token for Google from the sign-in result
        let accessToken = null;
        try {
            // Different SDK builds expose the access token in different places
            accessToken = (result && result.credential && result.credential.accessToken) || (result && result._tokenResponse && result._tokenResponse.oauthAccessToken) || null;
        } catch (e) { accessToken = null; }

        // If we have an access token, call People API to get birthdays and genders (if user consented)
        if (accessToken) {
            try {
                const resp = await fetch('https://people.googleapis.com/v1/people/me?personFields=birthdays,genders', {
                    headers: { Authorization: 'Bearer ' + accessToken }
                });
                if (resp.ok) {
                    const data = await resp.json();
                    // Extract birthday (prefer metadata/standard date)
                    let dob = null;
                    if (Array.isArray(data.birthdays) && data.birthdays.length > 0) {
                        const b = data.birthdays[0];
                        if (b.date) {
                            const y = b.date.year || 1970;
                            const m = (b.date.month || 1);
                            const d = (b.date.day || 1);
                            // Format YYYY-MM-DD for input[type=date]
                            dob = `${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                        }
                    }
                    // Extract gender if present
                    let gender = null;
                    if (Array.isArray(data.genders) && data.genders.length > 0) {
                        gender = data.genders[0].value || null;
                    }
                    // Attach extra profile details
                    window.userProfile = Object.assign({}, window.userProfile, { dob: dob, gender: gender });
                }
            } catch (e) {
                console.warn('People API call failed or no consent:', e);
            }
        }

        dispatchAuthChange(user);
        updateDbStatus('connected', 'Connected (Google)');
        return user;
    } catch (e) {
        console.error('Google sign-in failed:', e);
        updateDbStatus('error', 'Google sign-in failed');
        throw e;
    }
};

// Clear user profile document from Firestore
window.clearUserProfile = async function() {
    if (!firebaseReady()) throw new Error('Firebase not initialized');
    if (!window.userId) throw new Error('User not authenticated');
    try {
        const refPath = `artifacts/${appId}/users/${window.userId}/profile`;
        const docRef = doc(window.db, refPath);
        await deleteDoc(docRef);
        return { ok: true };
    } catch (e) {
        console.error('clearUserProfile failed:', e);
        throw e;
    }
};

window.signOutGoogle = async function() {
    try {
        if (!window.auth) return;
        await firebaseSignOut(window.auth);
        window.userId = null;
        window.userProfile = null;
        dispatchAuthChange(null);
        updateDbStatus('connected', 'Signed out');
    } catch (e) {
        console.error('Sign-out failed:', e);
        throw e;
    }
};

function updateDbStatus(state, message) {
    try {
        const badge = document.getElementById('db-connection-status');
        const devMsg = document.getElementById('dev-firebase-msg');
        if (badge) {
            if (state === 'connected') { badge.textContent = 'DB: Connected'; badge.className = 'ml-4 px-3 py-1 rounded-full text-sm font-semibold bg-emerald-400 text-white'; }
            else if (state === 'connecting') { badge.textContent = 'DB: Connecting...'; badge.className = 'ml-4 px-3 py-1 rounded-full text-sm font-semibold bg-yellow-300 text-primary-dark'; }
            else if (state === 'error') { badge.textContent = 'DB: Error'; badge.className = 'ml-4 px-3 py-1 rounded-full text-sm font-semibold bg-rose-500 text-white'; }
            else { badge.textContent = 'DB: Disconnected'; badge.className = 'ml-4 px-3 py-1 rounded-full text-sm font-semibold bg-gray-200 text-primary-dark'; }
        }
        if (devMsg && message) devMsg.textContent = message;
    } catch (e) { console.warn('updateDbStatus failed:', e); }
}

// Expose a test write function for dev debugging
window.testDbWrite = async function() {
    if (!firebaseReady()) throw new Error('Firebase not initialized');
    try {
        const pubRef = collection(window.db, `artifacts/${appId}/public_searches`);
        await addDoc(pubRef, { name: 'test-user', activity: 'test', caloriesBurnt: 1, durationMinutes: 1, timestamp: serverTimestamp() });
        return { ok: true };
    } catch (e) {
        console.error('testDbWrite failed:', e);
        throw e;
    }
};

// Auto-init when global config is present
(function autoInitIfPresent() {
    try {
        const cfg = typeof __firebase_config !== 'undefined' && __firebase_config ? JSON.parse(__firebase_config) : null;
        const token = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
        if (cfg) window.initFirebaseFromObject(cfg, token);
    } catch (e) { console.warn('Could not auto-init Firebase from __firebase_config:', e); }
})();
