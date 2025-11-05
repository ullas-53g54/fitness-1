// app.js - UI wiring and non-module logic
window.__MET_VALUES = { running:8.0, cycling:7.5, weight_training:3.5, yoga:2.5, walking:3.0 };

// Modal alert helpers used by other modules
window.alertBox = function(title, message) {
    const modal = document.getElementById('custom-modal');
    if (!modal) { window.alert(`${title}: ${message}`); return; }
    const titleEl = document.getElementById('modal-title');
    const msgEl = document.getElementById('modal-message');
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    modal.classList.remove('hidden');
};

window.closeModal = function() {
    const modal = document.getElementById('custom-modal');
    if (modal) modal.classList.add('hidden');
};

// --- NEW: Email parsing and suggested-stats generation helpers ---
function parseEmailToName(email) {
    if (!email || typeof email !== 'string') return '';
    // Take local part (before @), split on non-alphanumeric characters
    const local = email.split('@')[0] || '';
    // Replace dots/underscores/hyphens with space, split and capitalize
    const parts = local.replace(/[._-]+/g, ' ').split(' ').filter(Boolean);
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

function estimateHeightByGenderAndAge(gender, age) {
    // Simple heuristic averages (adult): adjust slightly by age
    let base = 170; // neutral fallback
    if (gender === 'male') base = 175;
    if (gender === 'female') base = 162;
    // adjust: older adults slightly shorter (-0.1 cm per year over 30)
    if (age > 30) base = base - ((age - 30) * 0.1);
    if (age < 18) base = base - ((18 - age) * 0.3); // younger smaller
    return Math.round(base);
}

function computeBMI(weightKg, heightCm) {
    if (!weightKg || !heightCm) return null;
    const h = heightCm / 100;
    return Math.round((weightKg / (h * h)) * 10) / 10;
}

function generateSuggestedStatsFromInputs() {
    const emailEl = document.getElementById('user_email');
    const dobEl = document.getElementById('user_dob');
    const genderEl = document.getElementById('user_gender');
    const weightEl = document.getElementById('weight_kg');

    const email = emailEl ? emailEl.value.trim() : '';
    const dob = dobEl ? dobEl.value : '';
    const gender = genderEl ? genderEl.value : 'unknown';
    let age = null;
    if (dob) {
        const d = new Date(dob);
        if (!isNaN(d)) {
            const now = new Date();
            age = now.getFullYear() - d.getFullYear();
            const m = now.getMonth() - d.getMonth();
            if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
        }
    }

    const suggestedHeight = estimateHeightByGenderAndAge(gender, age || 30);

    // If weight is missing, suggest a weight using a healthy BMI ~22
    let currentWeight = weightEl && weightEl.value ? parseFloat(weightEl.value) : null;
    if (!currentWeight || currentWeight <= 0) {
        currentWeight = Math.round(22 * (suggestedHeight/100) * (suggestedHeight/100) * 10) / 10;
    }

    const bmi = computeBMI(currentWeight, suggestedHeight);

    // Update UI
    const suggestedPanel = document.getElementById('suggested-stats');
    const hEl = document.getElementById('suggested-height');
    const wEl = document.getElementById('suggested-weight');
    const bmiEl = document.getElementById('suggested-bmi');
    if (hEl) hEl.textContent = suggestedHeight + ' cm';
    if (wEl) wEl.textContent = currentWeight + ' kg';
    if (bmiEl) bmiEl.textContent = bmi !== null ? bmi : '--';
    if (suggestedPanel) suggestedPanel.classList.remove('hidden');

    // Fill the weight input if it was empty
    if (weightEl && (!weightEl.value || Number(weightEl.value) <= 0)) {
        weightEl.value = currentWeight;
    }
}

function attachEmailGenerateHandlers() {
    const autoBtn = document.getElementById('autofill-name-from-email');
    const genBtn = document.getElementById('generate-suggested-stats');
    if (autoBtn) {
        autoBtn.addEventListener('click', () => {
            const emailEl = document.getElementById('user_email');
            const nameEl = document.getElementById('user_name');
            if (!emailEl || !emailEl.value) { alertBox('Missing Email','Please enter an email first.'); return; }
            const name = parseEmailToName(emailEl.value);
            if (name && nameEl && !nameEl.value) {
                nameEl.value = name;
                alertBox('Auto-fill', `Name set to: ${name}`);
            } else if (nameEl && nameEl.value) {
                alertBox('Notice', 'Name field already has a value. Clear it first to overwrite.');
            } else {
                alertBox('Auto-fill', 'Could not extract a name from the email.');
            }
        });
    }
    if (genBtn) {
        genBtn.addEventListener('click', () => {
            generateSuggestedStatsFromInputs();
        });
    }
}

// Ensure calculateAndLogCalories exists (in case firebase-init.js hasn't executed yet)
if (typeof window.calculateAndLogCalories !== 'function') {
    window.calculateAndLogCalories = function(event) {
        event.preventDefault();
        const form = event.target;
        const activity = form.activity.value;
        const durationMinutes = parseFloat(form.duration_minutes.value);
        const weightKg = parseFloat(form.weight_kg.value);
        if (durationMinutes <= 0 || weightKg <= 0 || !activity) {
            alertBox('Input Error','Please ensure all fields are filled with valid positive numbers.');
            return;
        }
        const met = window.__MET_VALUES[activity] || 1;
        const calories = Math.round(met * weightKg * (durationMinutes/60));
        alertBox('Success', `Estimated ${calories} kCal burnt for ${activity}`);
        form.reset();
    };
}

const trainersData = [
    // FRESH URLs for a guaranteed reload
    { name: "Samuvelu", specialization: "Strength & Conditioning", experience: "9 Years", description: "Certified powerlifting coach specializing in muscle gain and personalized strength routines.", image: "../assets/images/samuvelu.jpeg" },
    { name: "Tejas PM", specialization: "Cardio & Weight Loss", experience: "6 Years", description: "Expert in HIIT, marathon prep, and sustainable nutrition plans for rapid fat loss.", image: "../assets/images/tejas.jpeg" },
    { name: "Rethu", specialization: "Yoga & Mobility", experience: "10 Years", description: "RYT 500 instructor focused on injury prevention, flexibility, and mind-body connection.", image: "../assets/images/rethu.jpeg" }
];
// Weekly program mapping: index = Sunday(0) .. Saturday(6)
const weeklyPrimaryTrainerIndex = [0,1,2,0,1,2,0];

// Weekly schedule: what will be taught each day (Sunday..Saturday)
const weeklyPrograms = [
    {
        title: 'Full Body Strength (Beginner Focus)',
        trainerIndex: 0,
        items: [
            'Warm-up: Dynamic mobility & joint prep (5 mins)',
            'Squat patterning — 3×10 bodyweight or goblet',
            'Push mechanics — incline push-ups 3×8-12',
            'Hinge/Deadlift mechanics — 3×8 light kettlebell',
            'Core: Plank variations 3×30s',
            'Cool-down & stretching (5 mins)'
        ]
    },
    {
        title: 'Cardio & Fat Loss (HIIT)',
        trainerIndex: 1,
        items: [
            'Warm-up: light jog & mobility (5 mins)',
            'Intervals: 8×30s hard / 60s easy',
            'Bodyweight circuit: lunges, mountain climbers, burpees (3 rounds)',
            'Low-intensity steady state cooldown (10 mins)'
        ]
    },
    {
        title: 'Yoga & Mobility Flow',
        trainerIndex: 2,
        items: [
            'Breathwork & centering (5 mins)',
            'Sun salutations & hip openers (10 mins)',
            'Strengthening poses: chair, warrior sequences (3 rounds)',
            'Deep stretching & relaxation (10 mins)'
        ]
    },
    {
        title: 'Upper Body Strength',
        trainerIndex: 0,
        items: [
            'Warm-up: shoulder mobility (5 mins)',
            'Pull-focused sets: rows or assisted pull-ups 3×8',
            'Pressing: dumbbell bench/press 3×8',
            'Accessory: arm/core circuit 3 rounds'
        ]
    },
    {
        title: 'Lower Body & Power',
        trainerIndex: 1,
        items: [
            'Warm-up: glute activation (5 mins)',
            'Squat variations 4×5 or 3×8',
            'Explosive work: jump squats or kettlebell swings',
            'Hamstring work & mobility'
        ]
    },
    {
        title: 'Active Recovery & Mobility',
        trainerIndex: 2,
        items: [
            'Light mobility sequence (15 mins)',
            'Yoga straps & assisted stretches',
            'Guided breath & myofascial release'
        ]
    },
    {
        title: 'Mixed Conditioning & Skills',
        trainerIndex: 0,
        items: [
            'Skill work: movement patterns (10 mins)',
            'Mixed circuit: short conditioning + strength (20 mins)',
            'Cooldown & mobility (10 mins)'
        ]
    }
];

function getScheduleForDay(dayIndex) {
    if (weeklyPrograms && weeklyPrograms[dayIndex]) return weeklyPrograms[dayIndex];
    return { title: 'General Program', items: ['Check with trainer for today\'s plan.'] };
}

function getTodayDayIndex(override) {
    // override for testing (0..6) otherwise use real today
    if (typeof override === 'number' && override >=0 && override <=6) return override;
    try { return new Date().getDay(); } catch(e) { return 0; }
}

function getProgramForDay(dayIndex) {
    const primary = (weeklyPrimaryTrainerIndex && weeklyPrimaryTrainerIndex[dayIndex] !== undefined) ? weeklyPrimaryTrainerIndex[dayIndex] : null;
    return { dayIndex, primaryIndex: primary };
}

// Define color palette for the trainer blocks
const COLOR_PALETTE = [
    { background: '#f8f4ff', border: '#7e22ce', accent: '#a78bfa' }, // Deep Purple
    { background: '#f5fff8', border: '#10b981', accent: '#6ee7b7' }, // Emerald Green
    { background: '#fff9f5', border: '#f97316', accent: '#fdba74' }, // Bright Orange
];


function renderTrainers(dayOverride) {
    const gridContainer = document.getElementById('trainers-grid');
    if (!gridContainer) return;

    const dayIdx = getTodayDayIndex(dayOverride);
    const prog = getProgramForDay(dayIdx);
    const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

    // Insert a simple header showing today's program
    const dayHeader = document.createElement('div');
    dayHeader.className = 'mb-6 text-center w-full';
    dayHeader.style.gridColumn = '1 / -1';
    dayHeader.style.textAlign = 'center';
    dayHeader.innerHTML = `<h2 class="text-3xl font-bold">Today's Focus — ${dayNames[dayIdx]}</h2>`;

    // build cards and highlight the primary trainer for the day
    const todaySchedule = getScheduleForDay(dayIdx);
    const html = trainersData.map((trainer, idx) => {
        const colors = COLOR_PALETTE[idx % COLOR_PALETTE.length]; // Cycle colors
        
        // Ensure image selection is correct (Handles both single string and array of images)
        const img = Array.isArray(trainer.image) ? trainer.image[Math.floor(Math.random()*trainer.image.length)] : trainer.image;
        
        const isTodayPrimary = (prog.primaryIndex === idx);
        const extraBorder = isTodayPrimary ? `border-4 ring-4 ring-[${colors.accent}]` : '';
        
        // Trainer Card (Simplified for robust image loading)
        const trainerCard = `
            <div class="card overflow-hidden text-left relative" data-trainer-index="${idx}" 
                 style="width:280px;height:auto;margin:0;flex-shrink:0;">
                
                <img src="${img}" alt="${trainer.name}'s photo" 
                     style="display:block; width:110px; height:110px; margin:0 auto 16px; border-radius:50%; object-fit:cover; border:4px solid ${colors.border}; box-shadow:0 3px 8px rgba(0,0,0,0.12);"
                     onerror="this.onerror=null; this.src='https://via.placeholder.com/110?text=Error';"
                >
                <h3 class="text-2xl font-bold text-primary-indigo text-center" style="color:${colors.border}"><span class="trainer-name-row"><span class="trainer-name">${trainer.name}</span></span></h3>
                <p class="text-md font-semibold text-accent-gold text-center mb-4" style="color:${colors.accent}">${trainer.specialization}</p>
                <p class="text-sm text-gray-600 mb-4 text-center">${trainer.description}</p>
                <div class="text-center"><span class="inline-block text-white text-xs font-semibold px-3 py-1 rounded-full shadow-lg" style="background-color: ${colors.border};">${trainer.experience} Experience</span></div>
            </div>
        `;
        
        // Session Snippet
        const sessionSnippet = `
            <div class="session-snippet" style="margin-left:12px;padding:8px;background:#ffffff;border-radius:8px;border:1px solid ${colors.accent};flex-grow:1;min-width:300px;position:relative;">
                <div style="position:absolute;left:-1px;top:-1px;bottom:-1px;width:6px;background-image:linear-gradient(to bottom, ${colors.accent}, ${colors.border});border-radius:8px 0 0 8px;"></div>
                <div style="font-weight:700;color:${colors.border};margin-bottom:6px;font-size:14px;padding-left:10px;">Today's Session</div>
                <div style="font-weight:600;color:#333;margin-bottom:6px;font-size:13px;padding-left:10px;">${todaySchedule.title}</div>
                <ul style="padding-left:26px;color:#444;margin:0;font-size:13px;line-height:1.4;">
                    ${todaySchedule.items.map(i=>`<li>• ${i}</li>`).join('')}
                </ul>
                <div style="margin-top:8px;color:#666;font-size:13px;padding-left:10px;">Trainer: <strong>${trainer.name}</strong></div>
            </div>
        `;

        // Combining Trainer Card and Session Snippet
        return `
        <div class="trainer-program-block" style="display:flex;flex-direction:row;align-items:flex-start;gap:12px;width:100%;max-width:700px;margin-bottom:24px;border:1px solid ${colors.accent};padding:16px;border-radius:10px;box-shadow:0 4px 10px rgba(0,0,0,0.05); background-color:${colors.background};">
            ${trainerCard}
            ${sessionSnippet}
        </div>
    `}).join('');

    // Clear existing and append header + the list of trainer+session rows
    gridContainer.innerHTML = '';
    gridContainer.appendChild(dayHeader);

    const mainContentArea = document.createElement('div');
    mainContentArea.className = 'w-full flex flex-col items-center'; // Stack blocks vertically and center them
    mainContentArea.innerHTML = html; // Directly append the generated blocks

    gridContainer.appendChild(mainContentArea);

    // schedule a refresh at next midnight so the day's program updates while open
    scheduleMidnightRefresh();
}

document.addEventListener('DOMContentLoaded', () => {
    renderTrainers();

    // Theme toggle logic
    const html = document.documentElement;
    const themeBtn = document.getElementById('theme-toggle');
    const themeIcon = document.getElementById('theme-toggle-icon');
    const THEME_KEY = 'ullas-theme';

    function setTheme(mode) {
        if (mode === 'dark') {
            html.classList.add('dark');
            if (themeIcon) themeIcon.textContent = '☀️';
        } else {
            html.classList.remove('dark');
            if (themeIcon) themeIcon.textContent = '🌙';
        }
        localStorage.setItem(THEME_KEY, mode);
    }

    // Load theme preference
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        setTheme('dark');
    } else {
        setTheme('light');
    }

    if (themeBtn) {
        themeBtn.addEventListener('click', () => {
            setTheme(html.classList.contains('dark') ? 'light' : 'dark');
        });
    }

    // Wire dev Firebase panel (if present)
    const toggleBtn = document.getElementById('dev-firebase-toggle');
    const panel = document.getElementById('dev-firebase-panel');
    const closeBtn = document.getElementById('dev-firebase-close');
    const initBtn = document.getElementById('dev-firebase-init');
    const cfgInput = document.getElementById('dev-firebase-config');
    const tokenInput = document.getElementById('dev-firebase-token');
    const msg = document.getElementById('dev-firebase-msg');

    if (toggleBtn && panel) toggleBtn.addEventListener('click', () => panel.classList.toggle('hidden'));
    if (closeBtn && panel) closeBtn.addEventListener('click', () => panel.classList.add('hidden'));

    if (initBtn) initBtn.addEventListener('click', () => {
        msg.textContent = '';
        let cfgText = cfgInput.value.trim();
        if (!cfgText) { msg.textContent = 'Please paste a firebaseConfig JSON.'; return; }
        try {
            // Allow pasting either a JSON object or a raw JS object representation
            let cfg = null;
            try { cfg = JSON.parse(cfgText); } catch (e) { cfg = cfgText; }
            // If cfg is still a string, ask user to paste full object
            if (typeof cfg === 'string') {
                msg.textContent = 'It looks like you pasted a string (maybe only the apiKey). Please paste the full firebaseConfig object (apiKey, authDomain, projectId, appId).';
                return;
            }

            // Basic validation
            const required = ['apiKey','authDomain','projectId','appId'];
            const missing = required.filter(k => !cfg[k]);
            if (missing.length) {
                msg.textContent = 'Missing keys in firebaseConfig: ' + missing.join(', ') + '. Paste the full object from Firebase Console -> Project settings -> Your apps.';
                return;
            }

            const token = tokenInput.value.trim() || null;
            if (typeof initFirebaseFromObject === 'function') {
                try {
                    initFirebaseFromObject(cfg, token);
                    // Save for future sessions
                    localStorage.setItem('dev_firebase_config', JSON.stringify(cfg));
                    msg.textContent = 'Initializing... check console for progress.';
                    // Keep panel open but show status; it will be auto-hidden on success by firebase-init if desired
                } catch (errInner) {
                    msg.textContent = 'Initialization error: ' + (errInner && errInner.message ? errInner.message : errInner);
                }
            } else {
                msg.textContent = 'initFirebaseFromObject not available.';
            }
        } catch (e) { msg.textContent = 'Invalid JSON: ' + e.message; }
    });

    // Test DB write button
    const testBtn = document.getElementById('dev-firebase-test');
    if (testBtn) testBtn.addEventListener('click', async () => {
        msg.textContent = 'Running test write...';
        if (typeof testDbWrite !== 'function') { msg.textContent = 'testDbWrite not available. Init Firebase first.'; return; }
        try {
            await testDbWrite();
            msg.textContent = 'Test write successful! Check Firestore (public_searches).';
        } catch (e) {
            msg.textContent = 'Test write failed: ' + (e && e.message ? e.message : e);
        }
    });

    // Wire new email/name/auto-generate handlers (if present)
    try { attachEmailGenerateHandlers(); } catch (e) { console.warn('attachEmailGenerateHandlers failed', e); }
    
    // Wire Google Sign-in / Sign-out UI if present
    const gSignInBtn = document.getElementById('google-signin-btn');
    const gSignOutBtn = document.getElementById('google-signout-btn');
    if (gSignInBtn) gSignInBtn.addEventListener('click', async () => {
        // If Firebase isn't initialized, try auto-init from embedded __firebase_config (if present).
        if (!window.auth) {
            try {
                if (typeof __firebase_config !== 'undefined' && __firebase_config) {
                    // parse config (it may be a JSON string or object)
                    let cfg = null;
                    try { cfg = (typeof __firebase_config === 'string') ? JSON.parse(__firebase_config) : __firebase_config; } catch (e) { cfg = __firebase_config; }
                    if (cfg && typeof initFirebaseFromObject === 'function') {
                        // show dev panel briefly to surface status
                        const devPanel = document.getElementById('dev-firebase-panel');
                        if (devPanel) devPanel.classList.remove('hidden');
                        // Start init (don't await directly)
                        try { initFirebaseFromObject(cfg); } catch (e) { /* ignore */ }

                        // Wait for auth-ready signal (firebase-auth-changed) or until window.auth is set
                        const ready = await new Promise((resolve) => {
                            let resolved = false;
                            const onAuth = (ev) => { if (!resolved) { resolved = true; window.removeEventListener('firebase-auth-changed', onAuth); clearInterval(checkI); resolve(true); } };
                            window.addEventListener('firebase-auth-changed', onAuth);
                            const checkI = setInterval(() => {
                                if (window.auth) { if (!resolved) { resolved = true; window.removeEventListener('firebase-auth-changed', onAuth); clearInterval(checkI); resolve(true); } }
                            }, 200);
                            // timeout 10s
                            setTimeout(() => { if (!resolved) { resolved = true; window.removeEventListener('firebase-auth-changed', onAuth); clearInterval(checkI); resolve(false); } }, 10000);
                        });
                        if (!ready) {
                            alertBox('Init timed out', 'Automatic Firebase initialization timed out. Open the Dev Firebase panel and paste your config to initialize manually.');
                            return;
                        }
                    } else {
                        const devPanel = document.getElementById('dev-firebase-panel'); if (devPanel) devPanel.classList.remove('hidden');
                        alertBox('Firebase not initialized', 'No usable embedded config found. Paste firebaseConfig into the Dev Firebase panel and click Init.');
                        return;
                    }
                } else {
                    const devPanel = document.getElementById('dev-firebase-panel');
                    if (devPanel) devPanel.classList.remove('hidden');
                    alertBox('Firebase not initialized', 'Open the "Firebase Dev Connect" panel (bottom-right), paste your firebaseConfig JSON and click Init, then try signing in again.');
                    return;
                }
            } catch (e) {
                alertBox('Init error', e.message || e);
                return;
            }
        }

        // At this point Firebase should be initialized
        if (typeof window.signInWithGoogle === 'function') {
            try {
                await window.signInWithGoogle();
            } catch (e) { alertBox('Sign-in failed', e.message || e); }
        } else {
            alertBox('Not ready', 'Firebase auth function not available. Initialize Firebase first.');
        }
    });
    if (gSignOutBtn) gSignOutBtn.addEventListener('click', async () => {
        if (typeof window.signOutGoogle === 'function') {
            try { await window.signOutGoogle(); } catch (e) { alertBox('Sign-out failed', e.message || e); }
        }
    });

    // Update UI when auth state changes
    window.addEventListener('firebase-auth-changed', (ev) => {
        const detail = ev.detail;
        const gIn = document.getElementById('google-signin-btn');
        const gOut = document.getElementById('google-signout-btn');
        if (detail && detail.email) {
            // signed in
            if (gIn) gIn.classList.add('hidden');
            if (gOut) gOut.classList.remove('hidden');
            // autofill name/email fields
            const emailEl = document.getElementById('user_email');
            const nameEl = document.getElementById('user_name');
            if (emailEl && !emailEl.value) emailEl.value = detail.email;
            if (nameEl && !nameEl.value && detail.displayName) nameEl.value = detail.displayName;
            // Try to load saved profile for this user
            if (typeof window.getUserProfile === 'function') {
                window.getUserProfile().then(profile => {
                    if (!profile) return;
                    try {
                        if (profile.dob && document.getElementById('user_dob')) document.getElementById('user_dob').value = profile.dob;
                        if (profile.gender && document.getElementById('user_gender')) document.getElementById('user_gender').value = profile.gender;
                        if (profile.weightKg && document.getElementById('weight_kg')) document.getElementById('weight_kg').value = profile.weightKg;
                        // If profile contains height or bmi, show suggested panel
                        if ((profile.heightCm || profile.bmi) && document.getElementById('suggested-stats')) {
                            const hEl = document.getElementById('suggested-height');
                            const wEl = document.getElementById('suggested-weight');
                            const bmiEl = document.getElementById('suggested-bmi');
                            if (profile.heightCm && hEl) hEl.textContent = profile.heightCm + ' cm';
                            if (profile.weightKg && wEl) wEl.textContent = profile.weightKg + ' kg';
                            if (profile.bmi && bmiEl) bmiEl.textContent = profile.bmi;
                            document.getElementById('suggested-stats').classList.remove('hidden');
                        }
                    } catch (e) { console.warn('apply profile to UI failed', e); }
                }).catch(e => console.warn('getUserProfile error', e));
            }
        } else {
            // signed out
            if (gIn) gIn.classList.remove('hidden');
            if (gOut) gOut.classList.add('hidden');
        }
    });

    // Save profile button handler
    const saveProfileBtn = document.getElementById('save-profile-btn');
    if (saveProfileBtn) {
        saveProfileBtn.addEventListener('click', async () => {
            const name = document.getElementById('user_name')?.value || '';
            const email = document.getElementById('user_email')?.value || '';
            const dob = document.getElementById('user_dob')?.value || '';
            const gender = document.getElementById('user_gender')?.value || '';
            const heightText = document.getElementById('suggested-height')?.textContent || '';
            const weightText = document.getElementById('suggested-weight')?.textContent || '';
            const bmiText = document.getElementById('suggested-bmi')?.textContent || '';
            const heightCm = heightText ? parseFloat(heightText.replace(/[^\d.]/g,'')) : null;
            const weightKg = weightText ? parseFloat(weightText.replace(/[^\d.]/g,'')) : null;
            const bmi = bmiText ? parseFloat(bmiText.replace(/[^\d.]/g,'')) : null;

            const profile = { name, email, dob, gender, heightCm, weightKg, bmi };

            if (typeof window.saveUserProfile !== 'function') {
                alertBox('Not available', 'Firebase not initialized. Use the Dev Firebase panel to initialize.');
                return;
            }

            try {
                await window.saveUserProfile(profile);
                alertBox('Saved', 'Your profile was saved to Firestore.');
            } catch (e) {
                alertBox('Save failed', e.message || 'Failed to save profile.');
            }
        });
    }

    // Clear profile button handler
    const clearProfileBtn = document.getElementById('clear-profile-btn');
    if (clearProfileBtn) {
        clearProfileBtn.addEventListener('click', async () => {
            if (typeof window.clearUserProfile !== 'function') {
                alertBox('Not available', 'Firebase not initialized. Use the Dev Firebase panel to initialize.');
                return;
            }
            if (!confirm('Are you sure you want to delete your saved profile from Firestore? This cannot be undone.')) return;
            try {
                await window.clearUserProfile();
                // Clear UI
                ['user_name','user_email','user_dob','user_gender','weight_kg'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
                const hEl = document.getElementById('suggested-height'); if (hEl) hEl.textContent = '-- cm';
                const wEl = document.getElementById('suggested-weight'); if (wEl) wEl.textContent = '-- kg';
                const bmiEl = document.getElementById('suggested-bmi'); if (bmiEl) bmiEl.textContent = '--';
                const sPanel = document.getElementById('suggested-stats'); if (sPanel) sPanel.classList.add('hidden');
                alertBox('Deleted', 'Your profile was removed from Firestore and the UI cleared.');
            } catch (e) {
                alertBox('Delete failed', e.message || 'Failed to delete profile.');
            }
        });
    }
});