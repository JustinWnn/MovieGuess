const API_KEY = '7357eb72a10e8c8e33e558ac4cf6a8c9';
const SUPABASE_URL = 'https://fxhgzvmlkrsrlsaecgxd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_d7XE4Yj7wrlNXmb1HA6PWw_v_jEcAz8';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const BASE_URL = 'https://api.themoviedb.org/3';
const TOTAL_ROUNDS = 7;
const STORAGE_KEY = 'movieGuessState';
const HISTORY_KEY = 'movieGuessPlayedIds';
const CURRENT_USER_KEY = 'movieGuessCurrentUser';

const genreMap = {
  all: '',
  action: 28,
  animation: 16,
  comedy: 35,
  fantasy: 14,
  horror: 27,
  mystery: 9648,
  romance: 10749,
  scifi: 878,
  thriller: 53
};

const params = new URLSearchParams(window.location.search);
const modeParam = params.get('mode') || 'easy';
const genreParam = params.get('genre') || 'all';

let roundMovies = [];
let backupMovies = [];
let currentRound = 0;
let score = 0;
let statsRecorded = false;
let isTransitioning = false;
let searchTimeout;
let highlightedIndex = -1;
let player = null;
let isPlayerReady = false;
let clipStart = 0;
let clipEnd = 0;
let clipConfigured = false;
let clipMonitorInterval = null;

const roundDisplay = document.getElementById('round-display');
const scoreDisplay = document.getElementById('score-display');
const videoShield = document.getElementById('video-shield');
const pauseIndicator = document.getElementById('pause-indicator');
const answerForm = document.getElementById('answer-form');
const guessInput = document.getElementById('guess-input');
const suggestionsList = document.getElementById('suggestions-list');
const submitBtn = document.getElementById('submit-btn');
const skipBtn = document.getElementById('skip-btn');
const feedbackMsg = document.getElementById('feedback-msg');
const resultModal = document.getElementById('result-modal');
const finalScore = document.getElementById('final-score');
const playAgainBtn = document.getElementById('play-again-btn');
const homeBtn = document.getElementById('home-btn');

async function recordUserStats() {
  if (statsRecorded) return;
  statsRecorded = true;

  const currentUser = localStorage.getItem(CURRENT_USER_KEY);
  if (!currentUser) return;

  try {
    await db.rpc('increment_user_stats', {
      p_username: currentUser,
      p_score: score
    });
  } catch (e) {}
}

function getPlayedIds() {
  try {
    const saved = localStorage.getItem(HISTORY_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch (e) {
    return [];
  }
}

function addPlayedId(id) {
  const played = getPlayedIds();
  if (!played.includes(id)) {
    played.push(id);
    if (played.length > 200) {
      played.shift();
    }
    localStorage.setItem(HISTORY_KEY, JSON.stringify(played));
  }
}

function buildDiscoverUrl(mode, genreQuery, isFallback) {
  if (mode === 'extreme') {
    const pickPopular = Math.random() < 0.5;
    if (pickPopular) {
      const page = isFallback ? Math.floor(Math.random() * 4) + 1 : Math.floor(Math.random() * 12) + 1;
      return `${BASE_URL}/discover/movie?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=2500&page=${page}${genreQuery}`;
    } else {
      const page = isFallback ? Math.floor(Math.random() * 15) + 1 : Math.floor(Math.random() * 65) + 1;
      return `${BASE_URL}/discover/movie?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=30&vote_count.lte=1500&page=${page}${genreQuery}`;
    }
  }
  const page = isFallback ? Math.floor(Math.random() * 4) + 1 : Math.floor(Math.random() * 8) + 1;
  return `${BASE_URL}/discover/movie?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=2500&page=${page}${genreQuery}`;
}

function saveGameState() {
  const state = {
    mode: modeParam,
    genre: genreParam,
    roundMovies,
    backupMovies,
    currentRound,
    score,
    statsRecorded
  };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadGameState() {
  const saved = sessionStorage.getItem(STORAGE_KEY);
  if (!saved) return false;

  try {
    const state = JSON.parse(saved);
    if (
      state.mode === modeParam &&
      state.genre === genreParam &&
      Array.isArray(state.roundMovies) &&
      state.roundMovies.length > 0
    ) {
      roundMovies = state.roundMovies;
      backupMovies = Array.isArray(state.backupMovies) ? state.backupMovies : [];
      currentRound = state.currentRound || 0;
      score = state.score || 0;
      statsRecorded = Boolean(state.statsRecorded);
      return true;
    }
  } catch (e) {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  return false;
}

async function isVideoEmbeddable(videoId) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    return res.ok;
  } catch (e) {
    return false;
  }
}

function handleBrokenVideo() {
  if (backupMovies.length > 0) {
    roundMovies[currentRound] = backupMovies.shift();
  } else {
    roundMovies.splice(currentRound, 1);
  }
  saveGameState();

  if (roundMovies.length === 0) {
    feedbackMsg.style.color = "#f87171";
    feedbackMsg.textContent = "Semua video gagal dimuat. Coba refresh atau ganti kategori.";
    setControlsDisabled(true);
    return;
  }

  if (currentRound < roundMovies.length) {
    loadRound(currentRound);
  } else {
    showGameOver();
  }
}

function initYouTubePlayer() {
  if (player) return;
  player = new YT.Player('movie-video', {
    playerVars: {
      autoplay: 1,
      controls: 0,
      disablekb: 1,
      fs: 0,
      iv_load_policy: 3,
      modestbranding: 1,
      rel: 0,
      playsinline: 1
    },
    events: {
      onReady: () => {
        isPlayerReady = true;
        startClipMonitor();
        if (roundMovies.length > 0) {
          if (currentRound >= roundMovies.length) {
            showGameOver();
          } else {
            loadRound(currentRound);
          }
        }
      },
      onError: () => {
        handleBrokenVideo();
      },
      onStateChange: (event) => {
        if (event.data === YT.PlayerState.PLAYING) {
          videoShield.classList.remove('paused');
          pauseIndicator.textContent = "PAUSED";

          if (!clipConfigured) {
            const duration = player.getDuration();
            if (duration > 0) {
              clipConfigured = true;
              if (modeParam === 'medium') {
                const mid = duration / 2;
                clipStart = Math.max(0, mid - 15);
                clipEnd = Math.min(duration, clipStart + 30);
                player.seekTo(clipStart, true);
              } else if (modeParam === 'hard' || modeParam === 'extreme') {
                const mid = duration / 2;
                clipStart = Math.max(0, mid - 5);
                clipEnd = Math.min(duration, clipStart + 10);
                player.seekTo(clipStart, true);
              } else {
                clipStart = 0;
                clipEnd = duration;
              }
            }
          }
        } else if (event.data === YT.PlayerState.PAUSED) {
          videoShield.classList.add('paused');
          pauseIndicator.textContent = "PAUSED";
        } else if (event.data === YT.PlayerState.UNSTARTED || event.data === YT.PlayerState.CUED) {
          videoShield.classList.add('paused');
          pauseIndicator.textContent = "CLICK TO PLAY";
        } else if (event.data === YT.PlayerState.ENDED) {
          player.seekTo(clipStart, true);
          player.playVideo();
        }
      }
    }
  });
}

window.onYouTubeIframeAPIReady = initYouTubePlayer;

if (window.YT && window.YT.Player) {
  initYouTubePlayer();
}

function startClipMonitor() {
  if (clipMonitorInterval) clearInterval(clipMonitorInterval);
  clipMonitorInterval = setInterval(() => {
    if (!isPlayerReady || !clipConfigured || isTransitioning) return;
    if (player.getPlayerState() === YT.PlayerState.PLAYING && clipEnd > 0) {
      if (player.getCurrentTime() >= clipEnd) {
        player.seekTo(clipStart, true);
      }
    }
  }, 200);
}

videoShield.addEventListener('click', () => {
  if (!isPlayerReady || isTransitioning || roundMovies.length === 0) return;

  const state = player.getPlayerState();
  if (state === YT.PlayerState.PLAYING) {
    player.pauseVideo();
  } else {
    player.playVideo();
  }
});

async function initGame() {
  if (loadGameState()) {
    roundDisplay.textContent = `Round ${Math.min(currentRound + 1, roundMovies.length)} / ${roundMovies.length}`;
    scoreDisplay.textContent = `Score: ${score}`;
    if (isPlayerReady) {
      if (currentRound >= roundMovies.length) {
        showGameOver();
      } else {
        loadRound(currentRound);
      }
    }
    return;
  }

  feedbackMsg.style.color = "#facc15";
  feedbackMsg.textContent = "Loading movie scenes...";
  setControlsDisabled(true);

  const genreQuery = genreMap[genreParam] ? `&with_genres=${genreMap[genreParam]}` : '';
  const playedIds = new Set(getPlayedIds());
  const usedInSession = new Set();
  const validPool = [];
  const targetPoolSize = TOTAL_ROUNDS + 5;

  try {
    for (let attempt = 0; attempt < 6 && validPool.length < targetPoolSize; attempt++) {
      const discoverUrl = buildDiscoverUrl(modeParam, genreQuery, attempt >= 4);
      const res = await fetch(discoverUrl);
      const data = await res.json();
      if (!data.results || data.results.length === 0) continue;

      const candidates = data.results.sort(() => Math.random() - 0.5);

      for (const movie of candidates) {
        if (validPool.length >= targetPoolSize) break;
        if (usedInSession.has(movie.id)) continue;
        if (attempt < 3 && playedIds.has(movie.id)) continue;

        usedInSession.add(movie.id);

        const videoRes = await fetch(`${BASE_URL}/movie/${movie.id}/videos?api_key=${API_KEY}`);
        const videoData = await videoRes.json();
        if (!videoData.results) continue;

        const ytVideos = videoData.results.filter(v => v.site === 'YouTube');
        const clip =
          ytVideos.find(v => v.type === 'Clip') ||
          ytVideos.find(v => v.type === 'Teaser') ||
          ytVideos.find(v => v.type === 'Trailer');

        if (clip) {
          const embeddable = await isVideoEmbeddable(clip.key);
          if (embeddable) {
            validPool.push({
              id: movie.id,
              videoId: clip.key,
              answer: movie.title
            });
          }
        }
      }
    }

    validPool.sort(() => Math.random() - 0.5);
    roundMovies = validPool.slice(0, TOTAL_ROUNDS);
    backupMovies = validPool.slice(TOTAL_ROUNDS);

    if (roundMovies.length > 0) {
      saveGameState();
      if (isPlayerReady) {
        loadRound(0);
      }
    } else {
      feedbackMsg.style.color = "#f87171";
      feedbackMsg.textContent = "Tidak ada video valid ditemukan untuk kategori ini.";
    }
  } catch (error) {
    feedbackMsg.style.color = "#f87171";
    feedbackMsg.textContent = "Gagal mengambil data dari API. Cek API Key kamu.";
  }
}

async function fetchSuggestions(query) {
  if (query.length < 2) {
    hideSuggestions();
    return;
  }

  try {
    const searchUrl = `${BASE_URL}/search/movie?api_key=${API_KEY}&language=en-US&query=${encodeURIComponent(query)}&page=1`;
    const res = await fetch(searchUrl);
    const data = await res.json();
    renderSuggestions(data.results.slice(0, 6));
  } catch (error) {
    hideSuggestions();
  }
}

function renderSuggestions(results) {
  suggestionsList.innerHTML = "";
  highlightedIndex = -1;

  if (!results || results.length === 0) {
    hideSuggestions();
    return;
  }

  results.forEach(movie => {
    const li = document.createElement('li');
    const year = movie.release_date ? movie.release_date.split('-')[0] : '';
    
    const titleSpan = document.createElement('span');
    titleSpan.textContent = movie.title;

    const yearSpan = document.createElement('span');
    yearSpan.className = 'year';
    yearSpan.textContent = year;

    li.appendChild(titleSpan);
    li.appendChild(yearSpan);

    li.addEventListener('click', () => {
      guessInput.value = movie.title;
      hideSuggestions();
      guessInput.focus();
    });

    suggestionsList.appendChild(li);
  });

  suggestionsList.classList.add('active');
}

function hideSuggestions() {
  suggestionsList.classList.remove('active');
  suggestionsList.innerHTML = "";
  highlightedIndex = -1;
}

guessInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  const query = guessInput.value.trim();
  searchTimeout = setTimeout(() => {
    fetchSuggestions(query);
  }, 250);
});

guessInput.addEventListener('keydown', (e) => {
  const items = suggestionsList.querySelectorAll('li');
  if (!suggestionsList.classList.contains('active') || items.length === 0) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    highlightedIndex = (highlightedIndex + 1) % items.length;
    updateHighlight(items);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    highlightedIndex = (highlightedIndex - 1 + items.length) % items.length;
    updateHighlight(items);
  } else if (e.key === 'Enter' && highlightedIndex >= 0) {
    e.preventDefault();
    items[highlightedIndex].click();
  } else if (e.key === 'Escape') {
    hideSuggestions();
  }
});

function updateHighlight(items) {
  items.forEach((item, idx) => {
    item.classList.toggle('highlighted', idx === highlightedIndex);
  });
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.input-wrapper')) {
    hideSuggestions();
  }
});

function setControlsDisabled(disabled) {
  guessInput.disabled = disabled;
  submitBtn.disabled = disabled;
  skipBtn.disabled = disabled;
}

function loadRound(index) {
  isTransitioning = false;
  clipConfigured = false;
  clipStart = 0;
  clipEnd = 0;
  setControlsDisabled(false);
  hideSuggestions();
  addPlayedId(roundMovies[index].id);
  roundDisplay.textContent = `Round ${index + 1} / ${roundMovies.length}`;
  scoreDisplay.textContent = `Score: ${score}`;
  player.loadVideoById(roundMovies[index].videoId);
  guessInput.value = "";
  feedbackMsg.textContent = "";
  guessInput.focus();
}

function showGameOver() {
  recordUserStats();
  saveGameState();
  setControlsDisabled(true);
  roundDisplay.textContent = `Round ${roundMovies.length} / ${roundMovies.length}`;
  scoreDisplay.textContent = `Score: ${score}`;
  if (isPlayerReady) {
    player.stopVideo();
  }
  finalScore.textContent = `Your Score: ${score} / ${roundMovies.length}`;
  resultModal.classList.add('active');
}

function nextRound() {
  currentRound++;
  saveGameState();
  if (currentRound < roundMovies.length) {
    loadRound(currentRound);
  } else {
    showGameOver();
  }
}

answerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (isTransitioning) return;

  hideSuggestions();
  const userGuess = guessInput.value.trim().toLowerCase();
  const correctAnswer = roundMovies[currentRound].answer.trim().toLowerCase();

  if (userGuess === correctAnswer) {
    isTransitioning = true;
    setControlsDisabled(true);
    score++;
    scoreDisplay.textContent = `Score: ${score}`;
    feedbackMsg.style.color = "#4ade80";
    feedbackMsg.textContent = `Benar! (${roundMovies[currentRound].answer})`;
    
    setTimeout(nextRound, 1500);
  } else {
    feedbackMsg.style.color = "#f87171";
    feedbackMsg.textContent = "Salah, coba pilih judul yang tepat atau klik Skip!";
  }
});

skipBtn.addEventListener('click', () => {
  if (isTransitioning) return;

  hideSuggestions();
  isTransitioning = true;
  setControlsDisabled(true);
  const correctTitle = roundMovies[currentRound].answer.toUpperCase();
  feedbackMsg.style.color = "#facc15";
  feedbackMsg.textContent = `Skipped! Jawabannya: ${correctTitle}`;

  setTimeout(nextRound, 1800);
});

playAgainBtn.addEventListener('click', () => {
  sessionStorage.removeItem(STORAGE_KEY);
  window.location.reload();
});

homeBtn.addEventListener('click', () => {
  sessionStorage.removeItem(STORAGE_KEY);
  window.location.href = 'index.html';
});

initGame();