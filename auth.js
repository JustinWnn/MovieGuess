const SUPABASE_URL = 'https://fxhgzvmlkrsrlsaecgxd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_d7XE4Yj7wrlNXmb1HA6PWw_v_jEcAz8';
const CURRENT_USER_KEY = 'movieGuessCurrentUser';
const CURRENT_AVATAR_KEY = 'movieGuessCurrentAvatar';

let db = null;
try {
  if (window.supabase && SUPABASE_URL.startsWith('https://')) {
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (e) {
  console.error('Supabase init error:', e);
}

function getCurrentUser() {
  return localStorage.getItem(CURRENT_USER_KEY);
}

function getCurrentAvatar() {
  return localStorage.getItem(CURRENT_AVATAR_KEY) || '';
}

function openAuthModalWithMode(mode = 'signup', noticeMessage = '') {
  const authModal = document.getElementById('auth-modal');
  const tabSignin = document.getElementById('tab-signin');
  const tabSignup = document.getElementById('tab-signup');
  const authForm = document.getElementById('auth-form');
  const authError = document.getElementById('auth-error');
  const authSubmitBtn = document.getElementById('auth-submit-btn');
  const authUsernameInput = document.getElementById('auth-username');

  if (!authModal) return;
  if (authForm) authForm.reset();

  if (mode === 'signup') {
    tabSignup.classList.add('active');
    tabSignin.classList.remove('active');
    authSubmitBtn.textContent = 'CREATE ACCOUNT';
  } else {
    tabSignin.classList.add('active');
    tabSignup.classList.remove('active');
    authSubmitBtn.textContent = 'SIGN IN';
  }

  authError.textContent = noticeMessage;
  authModal.classList.add('active');
  if (authUsernameInput) authUsernameInput.focus();
}

function renderAvatarElement(element, username, avatarUrl) {
  if (!element) return;
  if (avatarUrl) {
    element.innerHTML = `<img src="${avatarUrl}" alt="Avatar">`;
  } else {
    element.textContent = (username || 'U').charAt(0);
  }
}

function resizeImageToBase64(file, maxSize = 200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function recordUserStats(score, genre) {
  const currentUser = getCurrentUser();
  if (!currentUser || !db) return;

  try {
    await db.rpc('record_game_result', {
      p_username: currentUser,
      p_score: score,
      p_genre: genre || 'all'
    });
  } catch (e) {
    console.error('Failed to update user stats:', e);
  }
}

document.addEventListener('DOMContentLoaded', () => {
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
  const profileViewSection = document.getElementById('profile-view-section');
  const profileEditSection = document.getElementById('profile-edit-section');
  const editProfileBtn = document.getElementById('edit-profile-btn');
  const profileAvatarLg = document.getElementById('profile-avatar-lg');
  const profileUsername = document.getElementById('profile-username');
  const statGames = document.getElementById('stat-games');
  const statCorrect = document.getElementById('stat-correct');
  const statGenre = document.getElementById('stat-genre');
  const logoutBtn = document.getElementById('logout-btn');

  const editAvatarPreview = document.getElementById('edit-avatar-preview');
  const editAvatarInput = document.getElementById('edit-avatar-input');
  const editUsernameInput = document.getElementById('edit-username-input');
  const editProfileError = document.getElementById('edit-profile-error');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');
  const saveProfileBtn = document.getElementById('save-profile-btn');

  if (!openAuthBtn || !authModal) return;

  let authMode = 'signin';
  let pendingAvatarBase64 = null;

  function updateAuthUI() {
    const currentUser = getCurrentUser();
    const currentAvatar = getCurrentAvatar();
    if (currentUser) {
      openAuthBtn.style.display = 'none';
      userProfilePill.style.display = 'flex';
      renderAvatarElement(userAvatar, currentUser, currentAvatar);
      userNameLabel.textContent = currentUser;
    } else {
      openAuthBtn.style.display = 'block';
      userProfilePill.style.display = 'none';
    }
  }

  function showProfileView() {
    profileViewSection.style.display = 'block';
    profileEditSection.style.display = 'none';
  }

  function showProfileEdit() {
    const currentUser = getCurrentUser();
    const currentAvatar = getCurrentAvatar();
    pendingAvatarBase64 = null;
    editProfileError.textContent = '';
    editAvatarInput.value = '';
    editUsernameInput.value = currentUser || '';
    renderAvatarElement(editAvatarPreview, currentUser, currentAvatar);
    profileViewSection.style.display = 'none';
    profileEditSection.style.display = 'flex';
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

  openAuthBtn.addEventListener('click', () => {
    setAuthMode('signin');
    authForm.reset();
    authModal.classList.add('active');
    authUsernameInput.focus();
  });

  closeAuth.addEventListener('click', () => authModal.classList.remove('active'));
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) authModal.classList.remove('active');
  });

  tabSignin.addEventListener('click', () => setAuthMode('signin'));
  tabSignup.addEventListener('click', () => setAuthMode('signup'));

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
          .insert([{ username, password, games_played: 0, total_score: 0, total_win: 0, best_genre: '-' }]);

        if (error) {
          authError.textContent = 'Failed to create account.';
          authSubmitBtn.disabled = false;
          return;
        }

        localStorage.setItem(CURRENT_USER_KEY, username);
        localStorage.removeItem(CURRENT_AVATAR_KEY);
        authModal.classList.remove('active');
        updateAuthUI();
      } else {
        const { data: user, error } = await db
          .from('profiles')
          .select('username, password, avatar_url')
          .eq('username', username)
          .maybeSingle();

        if (error || !user || user.password !== password) {
          authError.textContent = 'Invalid name or password.';
          authSubmitBtn.disabled = false;
          return;
        }

        localStorage.setItem(CURRENT_USER_KEY, user.username);
        if (user.avatar_url) {
          localStorage.setItem(CURRENT_AVATAR_KEY, user.avatar_url);
        } else {
          localStorage.removeItem(CURRENT_AVATAR_KEY);
        }
        authModal.classList.remove('active');
        updateAuthUI();
      }
    } catch (err) {
      authError.textContent = 'Database connection error.';
    }

    authSubmitBtn.disabled = false;
  });

  async function loadProfileModalData() {
    const currentUser = getCurrentUser();
    if (!currentUser) return;

    showProfileView();
    renderAvatarElement(profileAvatarLg, currentUser, getCurrentAvatar());
    profileUsername.textContent = currentUser;
    statGames.textContent = '...';
    statCorrect.textContent = '...';
    statGenre.textContent = '...';
    profileModal.classList.add('active');

    if (!db) return;

    const { data } = await db
      .from('profiles')
      .select('games_played, total_score, best_genre, avatar_url')
      .eq('username', currentUser)
      .maybeSingle();

    if (data) {
      statGames.textContent = data.games_played || 0;
      statCorrect.textContent = data.total_score || 0;
      statGenre.textContent = data.best_genre || '-';
      if (data.avatar_url) {
        localStorage.setItem(CURRENT_AVATAR_KEY, data.avatar_url);
      } else {
        localStorage.removeItem(CURRENT_AVATAR_KEY);
      }
      renderAvatarElement(profileAvatarLg, currentUser, data.avatar_url);
      updateAuthUI();
    }
  }

  userProfilePill.addEventListener('click', loadProfileModalData);

  editProfileBtn.addEventListener('click', showProfileEdit);
  cancelEditBtn.addEventListener('click', showProfileView);

  editAvatarInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      pendingAvatarBase64 = await resizeImageToBase64(file, 200);
      renderAvatarElement(editAvatarPreview, editUsernameInput.value.trim(), pendingAvatarBase64);
    } catch (err) {
      editProfileError.textContent = 'Failed to process image.';
    }
  });

  profileEditSection.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!db) return;

    const oldUsername = getCurrentUser();
    const newUsername = editUsernameInput.value.trim();

    if (newUsername.length < 3) {
      editProfileError.textContent = 'Name must be at least 3 characters.';
      return;
    }

    saveProfileBtn.disabled = true;
    editProfileError.textContent = 'Saving...';

    try {
      const { data: status, error } = await db.rpc('update_user_profile', {
        p_old_username: oldUsername,
        p_new_username: newUsername,
        p_avatar_url: pendingAvatarBase64
      });

      if (error) {
        editProfileError.textContent = 'Failed to update profile.';
        saveProfileBtn.disabled = false;
        return;
      }

      if (status === 'USERNAME_TAKEN') {
        editProfileError.textContent = 'Name already taken. Choose another one.';
        saveProfileBtn.disabled = false;
        return;
      }

      localStorage.setItem(CURRENT_USER_KEY, newUsername);
      if (pendingAvatarBase64) {
        localStorage.setItem(CURRENT_AVATAR_KEY, pendingAvatarBase64);
      }

      updateAuthUI();
      await loadProfileModalData();
    } catch (err) {
      editProfileError.textContent = 'Database connection error.';
    }

    saveProfileBtn.disabled = false;
  });

  closeProfile.addEventListener('click', () => profileModal.classList.remove('active'));
  profileModal.addEventListener('click', (e) => {
    if (e.target === profileModal) profileModal.classList.remove('active');
  });

  logoutBtn.addEventListener('click', () => {
    localStorage.removeItem(CURRENT_USER_KEY);
    localStorage.removeItem(CURRENT_AVATAR_KEY);
    profileModal.classList.remove('active');
    updateAuthUI();
  });

  updateAuthUI();
});