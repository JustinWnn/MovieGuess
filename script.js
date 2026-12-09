const API_KEY = '7357eb72a10e8c8e33e558ac4cf6a8c9';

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

const startButton = document.getElementById('start-button');
const modeChoiceModal = document.getElementById('mode-choice-modal');
const closeChoice = document.getElementById('close-choice');
const chooseSoloBtn = document.getElementById('choose-solo-btn');
const choosePartyBtn = document.getElementById('choose-party-btn');

const setupModal = document.getElementById('setup-modal');
const closeModal = document.getElementById('close-modal');
const confirmPlay = document.getElementById('confirm-play');
const modeButtons = document.querySelectorAll('#mode-options .option-btn');
const genreButtons = document.querySelectorAll('#genre-options .option-btn');

const partyModal = document.getElementById('party-modal');
const closeParty = document.getElementById('close-party');
const tabCreateParty = document.getElementById('tab-create-party');
const tabJoinParty = document.getElementById('tab-join-party');
const createPartySection = document.getElementById('create-party-section');
const joinPartyForm = document.getElementById('join-party-form');
const decPlayerBtn = document.getElementById('dec-player-btn');
const incPlayerBtn = document.getElementById('inc-player-btn');
const maxPlayerValue = document.getElementById('max-player-value');
const partyModeButtons = document.querySelectorAll('#party-mode-options .option-btn');
const partyGenreButtons = document.querySelectorAll('#party-genre-options .option-btn');
const confirmCreateParty = document.getElementById('confirm-create-party');
const partyCreateError = document.getElementById('party-create-error');
const roomCodeInput = document.getElementById('room-code-input');
const partyJoinError = document.getElementById('party-join-error');

const rulesButton = document.getElementById('rules-button');
const rulesModal = document.getElementById('rules-modal');
const closeRules = document.getElementById('close-rules');

let selectedMode = 'easy';
let selectedGenre = 'all';
let partyMaxPlayers = 10;
let partySelectedMode = 'easy';
let partySelectedGenre = 'all';

startButton.addEventListener('click', () => {
  modeChoiceModal.classList.add('active');
});

closeChoice.addEventListener('click', () => modeChoiceModal.classList.remove('active'));
modeChoiceModal.addEventListener('click', (e) => {
  if (e.target === modeChoiceModal) modeChoiceModal.classList.remove('active');
});

chooseSoloBtn.addEventListener('click', () => {
  modeChoiceModal.classList.remove('active');
  setupModal.classList.add('active');
});

choosePartyBtn.addEventListener('click', () => {
  modeChoiceModal.classList.remove('active');
  const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;

  if (!currentUser) {
    if (typeof openAuthModalWithMode === 'function') {
      openAuthModalWithMode('signup', 'Please create an account first to play Party mode.');
    }
    return;
  }

  partyCreateError.textContent = '';
  partyJoinError.textContent = '';
  partyModal.classList.add('active');
});

closeModal.addEventListener('click', () => setupModal.classList.remove('active'));
setupModal.addEventListener('click', (e) => {
  if (e.target === setupModal) setupModal.classList.remove('active');
});

closeParty.addEventListener('click', () => partyModal.classList.remove('active'));
partyModal.addEventListener('click', (e) => {
  if (e.target === partyModal) partyModal.classList.remove('active');
});

tabCreateParty.addEventListener('click', () => {
  tabCreateParty.classList.add('active');
  tabJoinParty.classList.remove('active');
  createPartySection.style.display = 'block';
  joinPartyForm.style.display = 'none';
});

tabJoinParty.addEventListener('click', () => {
  tabJoinParty.classList.add('active');
  tabCreateParty.classList.remove('active');
  createPartySection.style.display = 'none';
  joinPartyForm.style.display = 'flex';
  roomCodeInput.focus();
});

decPlayerBtn.addEventListener('click', () => {
  if (partyMaxPlayers > 2) {
    partyMaxPlayers--;
    maxPlayerValue.textContent = partyMaxPlayers;
  }
});

incPlayerBtn.addEventListener('click', () => {
  if (partyMaxPlayers < 20) {
    partyMaxPlayers++;
    maxPlayerValue.textContent = partyMaxPlayers;
  }
});

rulesButton.addEventListener('click', () => rulesModal.classList.add('active'));
closeRules.addEventListener('click', () => rulesModal.classList.remove('active'));
rulesModal.addEventListener('click', (e) => {
  if (e.target === rulesModal) rulesModal.classList.remove('active');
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

partyModeButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    partyModeButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    partySelectedMode = btn.getAttribute('data-value');
  });
});

partyGenreButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    partyGenreButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    partySelectedGenre = btn.getAttribute('data-value');
  });
});

confirmPlay.addEventListener('click', () => {
  sessionStorage.removeItem('movieGuessState');
  window.location.href = `guess.html?mode=${selectedMode}&genre=${selectedGenre}`;
});

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

confirmCreateParty.addEventListener('click', async () => {
  const currentUser = getCurrentUser();
  if (!currentUser) {
    partyModal.classList.remove('active');
    openAuthModalWithMode('signup', 'Please create an account first.');
    return;
  }

  if (!db) {
    partyCreateError.textContent = 'Database not connected.';
    return;
  }

  confirmCreateParty.disabled = true;
  partyCreateError.textContent = 'Creating room...';

  const roomCode = generateRoomCode();
  const initialPlayers = [{
    username: currentUser,
    avatar_url: getCurrentAvatar() || '',
    score: 0,
    is_host: true,
    guessed_round: -1
  }];

  try {
    const { error } = await db
      .from('party_rooms')
      .insert([{
        room_code: roomCode,
        host_username: currentUser,
        max_players: partyMaxPlayers,
        mode: partySelectedMode,
        genre: partySelectedGenre,
        status: 'waiting',
        current_round: 0,
        players: initialPlayers
      }]);

    if (error) {
      partyCreateError.textContent = 'Failed to create room. Try again.';
      confirmCreateParty.disabled = false;
      return;
    }

    window.location.href = `party.html?room=${roomCode}`;
  } catch (err) {
    partyCreateError.textContent = 'Connection error.';
    confirmCreateParty.disabled = false;
  }
});

joinPartyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const currentUser = getCurrentUser();
  if (!currentUser) {
    partyModal.classList.remove('active');
    openAuthModalWithMode('signup', 'Please create an account first.');
    return;
  }

  const code = roomCodeInput.value.trim().toUpperCase();
  if (code.length < 4) {
    partyJoinError.textContent = 'Enter a valid room code.';
    return;
  }

  window.location.href = `party.html?room=${code}`;
});