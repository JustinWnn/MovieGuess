const SUPABASE_URL = 'https://fxhgzvmlkrsrlsaecgxd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_d7XE4Yj7wrlNXmb1HA6PWw_v_jEcAz8';

let db = null;
try {
  if (window.supabase && SUPABASE_URL.startsWith('https://')) {
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (e) {
  console.error('Supabase init error:', e);
}

const CURRENT_USER_KEY = 'movieGuessCurrentUser';

const heroSlides = document.getElementById('hero-slides');
const slideDots = document.querySelectorAll('.slide-dot');
const prevSlideBtn = document.getElementById('prev-slide');
const nextSlideBtn = document.getElementById('next-slide');

let currentSlide = 0;
const totalSlides = slideDots.length;
let slideInterval;

async function loadBackdropsFromAPI() {
  try {
    const res = await fetch(`https://api.themoviedb.org/3/trending/movie/week?api_key=${API_KEY}&language=en-US`);
    const data = await res.json();
    const withBackdrops = (data.results || []).filter(m => m.backdrop_path).slice(0, totalSlides);
    const slideElements = document.querySelectorAll('.hero-slide');

    withBackdrops.forEach((movie, index) => {
      if (slideElements[index]) {
        slideElements[index].style.backgroundImage = `url('https://image.tmdb.org/t/p/original${movie.backdrop_path}')`;
      }
    });
  } catch (e) {}
}

function goToSlide(index) {
  if (!heroSlides || totalSlides === 0) return;
  currentSlide = (index + totalSlides) % totalSlides;
  heroSlides.style.transform = `translateX(-${currentSlide * 100}%)`;
  slideDots.forEach(dot => dot.classList.remove('active'));
  if (slideDots[currentSlide]) {
    slideDots[currentSlide].classList.add('active');
  }
}

function startSlideTimer() {
  slideInterval = setInterval(() => {
    goToSlide(currentSlide + 1);
  }, 4000);
}

function resetSlideTimer() {
  clearInterval(slideInterval);
  startSlideTimer();
}

if (prevSlideBtn) {
  prevSlideBtn.addEventListener('click', () => {
    goToSlide(currentSlide - 1);
    resetSlideTimer();
  });
}

if (nextSlideBtn) {
  nextSlideBtn.addEventListener('click', () => {
    goToSlide(currentSlide + 1);
    resetSlideTimer();
  });
}

slideDots.forEach(dot => {
  dot.addEventListener('click', () => {
    const idx = parseInt(dot.getAttribute('data-index'));
    goToSlide(idx);
    resetSlideTimer();
  });
});

loadBackdropsFromAPI();
startSlideTimer();

const openAuthBtn = document.getElementById('open-auth-btn');
const userProfilePill = document.getElementById('user-profile-pill');
const userAvatar = document.getElementById('user-avatar');
const userNameLabel = document.getElementById('user-name-label');

const authModal = document.getElementById('auth-modal');
const closeAuth = document.getElementById('close-auth');
const tabSignin = document.getElementById('tab-signin');
const tabSignup = document.getElementById('tab-signup');
const authForm = document.getElementById('auth-form');
const authUsernameInput = document.getElementById('auth-username');
const authPasswordInput = document.getElementById('auth-password');
const authError = document.getElementById('auth-error');
const authSubmitBtn = document.getElementById('auth-submit-btn');

const profileModal = document.getElementById('profile-modal');
const closeProfile = document.getElementById('close-profile');
const profileAvatarLg = document.getElementById('profile-avatar-lg');
const profileUsername = document.getElementById('profile-username');
const statGames = document.getElementById('stat-games');
const statScore = document.getElementById('stat-score');
const logoutBtn = document.getElementById('logout-btn');

let authMode = 'signin';

function getCurrentUser() {
  return localStorage.getItem(CURRENT_USER_KEY);
}

function updateAuthUI() {
  if (!openAuthBtn || !userProfilePill) return;
  const currentUser = getCurrentUser();

  if (currentUser) {
    openAuthBtn.style.display = 'none';
    userProfilePill.style.display = 'flex';
    userAvatar.textContent = currentUser.charAt(0);
    userNameLabel.textContent = currentUser;
  } else {
    openAuthBtn.style.display = 'block';
    userProfilePill.style.display = 'none';
  }
}

function setAuthMode(mode) {
  authMode = mode;
  authError.textContent = '';
  if (mode === 'signin') {
    tabSignin.classList.add('active');
    tabSignup.classList.remove('active');
    authSubmitBtn.textContent = 'SIGN IN';
  } else {
    tabSignup.classList.add('active');
    tabSignin.classList.remove('active');
    authSubmitBtn.textContent = 'CREATE ACCOUNT';
  }
}

if (openAuthBtn) {
  openAuthBtn.addEventListener('click', () => {
    setAuthMode('signin');
    authForm.reset();
    authModal.classList.add('active');
    authUsernameInput.focus();
  });
}

if (closeAuth) {
  closeAuth.addEventListener('click', () => {
    authModal.classList.remove('active');
  });
}

if (authModal) {
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) {
      authModal.classList.remove('active');
    }
  });
}

if (tabSignin) tabSignin.addEventListener('click', () => setAuthMode('signin'));
if (tabSignup) tabSignup.addEventListener('click', () => setAuthMode('signup'));

if (authForm) {
  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!db) {
      authError.textContent = 'Database not configured. Check Supabase URL/Key.';
      return;
    }

    const username = authUsernameInput.value.trim();
    const password = authPasswordInput.value;

    if (username.length < 3) {
      authError.textContent = 'Name must be at least 3 characters.';
      return;
    }

    if (password.length < 4) {
      authError.textContent = 'Password must be at least 4 characters.';
      return;
    }

    authSubmitBtn.disabled = true;
    authError.textContent = 'Connecting...';

    try {
      if (authMode === 'signup') {
        const { data: existing } = await db
          .from('profiles')
          .select('username')
          .eq('username', username)
          .maybeSingle();

        if (existing) {
          authError.textContent = 'Name already taken. Choose another one.';
          authSubmitBtn.disabled = false;
          return;
        }

        const { error } = await db
          .from('profiles')
          .insert([{ username, password, games_played: 0, total_score: 0 }]);

        if (error) {
          authError.textContent = 'Failed to create account.';
          authSubmitBtn.disabled = false;
          return;
        }

        localStorage.setItem(CURRENT_USER_KEY, username);
        authModal.classList.remove('active');
        updateAuthUI();
      } else {
        const { data: user, error } = await db
          .from('profiles')
          .select('username, password')
          .eq('username', username)
          .maybeSingle();

        if (error || !user || user.password !== password) {
          authError.textContent = 'Invalid name or password.';
          authSubmitBtn.disabled = false;
          return;
        }

        localStorage.setItem(CURRENT_USER_KEY, user.username);
        authModal.classList.remove('active');
        updateAuthUI();
      }
    } catch (err) {
      authError.textContent = 'Database connection error.';
    }

    authSubmitBtn.disabled = false;
  });
}

if (userProfilePill) {
  userProfilePill.addEventListener('click', async () => {
    const currentUser = getCurrentUser();
    if (!currentUser) return;

    profileAvatarLg.textContent = currentUser.charAt(0);
    profileUsername.textContent = currentUser;
    statGames.textContent = '...';
    statScore.textContent = '...';
    profileModal.classList.add('active');

    if (!db) return;

    const { data } = await db
      .from('profiles')
      .select('games_played, total_score')
      .eq('username', currentUser)
      .maybeSingle();

    if (data) {
      statGames.textContent = data.games_played || 0;
      statScore.textContent = data.total_score || 0;
    }
  });
}

if (closeProfile) {
  closeProfile.addEventListener('click', () => {
    profileModal.classList.remove('active');
  });
}

if (profileModal) {
  profileModal.addEventListener('click', (e) => {
    if (e.target === profileModal) {
      profileModal.classList.remove('active');
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', () => {
    localStorage.removeItem(CURRENT_USER_KEY);
    profileModal.classList.remove('active');
    updateAuthUI();
  });
}

updateAuthUI();

const startButton = document.getElementById('start-button');
const setupModal = document.getElementById('setup-modal');
const closeModal = document.getElementById('close-modal');
const confirmPlay = document.getElementById('confirm-play');
const modeButtons = document.querySelectorAll('#mode-options .option-btn');
const genreButtons = document.querySelectorAll('#genre-options .option-btn');

const rulesButton = document.getElementById('rules-button');
const rulesModal = document.getElementById('rules-modal');
const closeRules = document.getElementById('close-rules');

let selectedMode = 'easy';
let selectedGenre = 'all';

startButton.addEventListener('click', () => {
  setupModal.classList.add('active');
});

closeModal.addEventListener('click', () => {
  setupModal.classList.remove('active');
});

setupModal.addEventListener('click', (e) => {
  if (e.target === setupModal) {
    setupModal.classList.remove('active');
  }
});

rulesButton.addEventListener('click', () => {
  rulesModal.classList.add('active');
});

closeRules.addEventListener('click', () => {
  rulesModal.classList.remove('active');
});

rulesModal.addEventListener('click', (e) => {
  if (e.target === rulesModal) {
    rulesModal.classList.remove('active');
  }
});

modeButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    modeButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.getAttribute('data-value');
  });
});

genreButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    genreButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedGenre = btn.getAttribute('data-value');
  });
});

confirmPlay.addEventListener('click', () => {
  sessionStorage.removeItem('movieGuessState');
  window.location.href = `guess.html?mode=${selectedMode}&genre=${selectedGenre}`;
});