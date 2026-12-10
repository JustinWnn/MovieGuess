const API_KEY = '7357eb72a10e8c8e33e558ac4cf6a8c9';
const BASE_URL = 'https://api.themoviedb.org/3';
const TOTAL_ROUNDS = 7;
const MAX_TRIES = 3;
const STORAGE_KEY = 'movieGuessState';
const HISTORY_KEY = 'movieGuessPlayedIds';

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
const isAnimeMode = genreParam === 'anime';
const selectedGenreId = genreMap[genreParam];

let roundMovies = [];
let backupMovies = [];
let currentRound = 0;
let score = 0;
let triesLeft = MAX_TRIES;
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
const livesDisplay = document.getElementById('lives-display');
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

function updateLivesDisplay() {
  if (!livesDisplay) return;
  const filled = '♥'.repeat(Math.max(0, triesLeft));
  const empty = '♡'.repeat(Math.max(0, MAX_TRIES - triesLeft));
  livesDisplay.textContent = `Tries: ${filled} ${empty}`.trim();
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
  const endpointType = isAnimeMode ? 'tv' : 'movie';

  if (mode === 'extreme') {
    const pickPopular = Math.random() < 0.5;
    if (pickPopular) {
      const page = isFallback ? Math.floor(Math.random() * 4) + 1 : Math.floor(Math.random() * 12) + 1;
      const minVotes = isAnimeMode ? 500 : 2500;
      return `${BASE_URL}/discover/${endpointType}?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=${minVotes}&page=${page}${genreQuery}`;
    } else {
      const page = isFallback ? Math.floor(Math.random() * 15) + 1 : Math.floor(Math.random() * 50) + 1;
      return `${BASE_URL}/discover/${endpointType}?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=30&vote_count.lte=1500&page=${page}${genreQuery}`;
    }
  }

  if (isAnimeMode) {
    const page = isFallback ? Math.floor(Math.random() * 5) + 1 : Math.floor(Math.random() * 10) + 1;
    return `${BASE_URL}/discover/tv?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=500&page=${page}${genreQuery}`;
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
    triesLeft,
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
      triesLeft = typeof state.triesLeft === 'number' ? state.triesLeft : MAX_TRIES;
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
    loadRound(currentRound, true);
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
            loadRound(currentRound, false);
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
    updateLivesDisplay();
    if (isPlayerReady) {
      if (currentRound >= roundMovies.length) {
        showGameOver();
      } else {
        loadRound(currentRound, false);
      }
    }
    return;
  }

  feedbackMsg.style.color = "#facc15";
  feedbackMsg.textContent = isAnimeMode ? "Loading anime scenes..." : "Loading movie scenes...";
  setControlsDisabled(true);
  updateLivesDisplay();

  const endpointType = isAnimeMode ? 'tv' : 'movie';
  const genreQuery = isAnimeMode
    ? '&with_genres=16&with_original_language=ja'
    : (genreMap[genreParam] ? `&with_genres=${genreMap[genreParam]}` : '');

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

      for (const item of candidates) {
        if (validPool.length >= targetPoolSize) break;
        if (usedInSession.has(item.id)) continue;
        if (attempt < 3 && playedIds.has(item.id)) continue;
        if (isAnimeMode && (item.original_language !== 'ja' || !item.genre_ids?.includes(16))) continue;
        if (!isAnimeMode && selectedGenreId && !item.genre_ids?.includes(selectedGenreId)) continue;

        const title = isAnimeMode ? item.name : item.title;
        if (!title) continue;

        usedInSession.add(item.id);

        const videoRes = await fetch(`${BASE_URL}/${endpointType}/${item.id}/videos?api_key=${API_KEY}`);
        const videoData = await videoRes.json();
        if (!videoData.results) continue;

        const ytVideos = videoData.results.filter(v => v.site === 'YouTube');
        const clip =
          ytVideos.find(v => v.type === 'Clip') ||
          ytVideos.find(v => v.type === 'Opening Credits') ||
          ytVideos.find(v => v.type === 'Teaser') ||
          ytVideos.find(v => v.type === 'Trailer');

        if (clip) {
          const embeddable = await isVideoEmbeddable(clip.key);
          if (embeddable) {
            validPool.push({
              id: item.id,
              videoId: clip.key,
              answer: title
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
        loadRound(0, true);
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

const STOP_WORDS = new Set(['the', 'of', 'and', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'with', 'by']);

function stemWord(word) {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function normalizeTitle(str) {
  return str
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bvol\.?\s*/g, 'volume ')
    .replace(/\bpt\.?\s*/g, 'part ')
    .replace(/\bii\b/g, '2')
    .replace(/\biii\b/g, '3')
    .replace(/\biv\b/g, '4')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(stemWord)
    .join(' ');
}

function getSimilarity(a, b) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;

  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  const maxLen = Math.max(a.length, b.length);
  return (maxLen - matrix[a.length][b.length]) / maxLen;
}

function extractNumbers(str) {
  return (str.match(/\d+/g) || []).join(',');
}

function isTokenFuzzyMatch(userNorm, answerNorm) {
  if (userNorm === answerNorm) return true;

  if (extractNumbers(userNorm) !== extractNumbers(answerNorm)) {
    return false;
  }

  const userWords = userNorm.split(' ').filter(Boolean);
  const answerWords = answerNorm.split(' ').filter(Boolean);

  if (userWords.length !== answerWords.length) {
    return false;
  }

  return userWords.every((uWord, idx) => {
    const aWord = answerWords[idx];
    if (uWord === aWord) return true;
    if (aWord.length < 5) return false;
    return getSimilarity(uWord, aWord) >= 0.8;
  });
}

async function fetchSuggestions(query) {
  if (query.length < 2) {
    hideSuggestions();
    return;
  }

  try {
    const searchEndpoint = isAnimeMode ? 'tv' : 'movie';
    const cleanQuery = query.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleanQuery) {
      hideSuggestions();
      return;
    }

    const rawWords = cleanQuery.toLowerCase().split(' ').filter(Boolean);
    const significantWords = rawWords.filter(w => !STOP_WORDS.has(w) && w.length >= 2);
    const searchTerms = new Set([cleanQuery]);

    significantWords.forEach(w => searchTerms.add(w));
    if (significantWords.length > 1) {
      searchTerms.add(significantWords.join(' '));
    }

    const requests = Array.from(searchTerms).map(term =>
      fetch(`${BASE_URL}/search/${searchEndpoint}?api_key=${API_KEY}&language=en-US&query=${encodeURIComponent(term)}&page=1`)
        .then(res => res.json())
        .then(data => data.results || [])
        .catch(() => [])
    );

    const allResults = (await Promise.all(requests)).flat();
    const uniqueMap = new Map();
    allResults.forEach(item => {
      if (item && item.id && !uniqueMap.has(item.id)) {
        if (!isAnimeMode || (item.original_language === 'ja' && Array.isArray(item.genre_ids) && item.genre_ids.includes(16))) {
          uniqueMap.set(item.id, item);
        }
      }
    });

    const normQueryWords = (significantWords.length > 0 ? significantWords : rawWords).map(stemWord);

    const scoredMovies = Array.from(uniqueMap.values()).map(item => {
      const displayTitle = isAnimeMode ? item.name : item.title;
      const normTitleWords = normalizeTitle(displayTitle).split(' ');
      const matchCount = normQueryWords.filter(qw =>
        normTitleWords.some(tw => tw.startsWith(qw) || (qw.length >= 5 && getSimilarity(qw, tw) >= 0.8))
      ).length;

      return { item, displayTitle, matchCount };
    });

    const filtered = scoredMovies.filter(obj => obj.matchCount > 0);
    const finalPool = filtered.length > 0 ? filtered : scoredMovies;

    finalPool.sort((a, b) => {
      if (b.matchCount !== a.matchCount) {
        return b.matchCount - a.matchCount;
      }
      return (b.item.popularity || 0) - (a.item.popularity || 0);
    });

    renderSuggestions(finalPool.slice(0, 6));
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

  results.forEach(({ item, displayTitle }) => {
    const li = document.createElement('li');
    const rawDate = isAnimeMode ? item.first_air_date : item.release_date;
    const year = rawDate ? rawDate.split('-')[0] : '';
    
    const titleSpan = document.createElement('span');
    titleSpan.textContent = displayTitle;

    const yearSpan = document.createElement('span');
    yearSpan.className = 'year';
    yearSpan.textContent = year;

    li.appendChild(titleSpan);
    li.appendChild(yearSpan);

    li.addEventListener('click', () => {
      guessInput.value = displayTitle;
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

function loadRound(index, resetTries = true) {
  isTransitioning = false;
  clipConfigured = false;
  clipStart = 0;
  clipEnd = 0;
  if (resetTries) {
    triesLeft = MAX_TRIES;
  }
  saveGameState();
  setControlsDisabled(false);
  hideSuggestions();
  addPlayedId(roundMovies[index].id);
  roundDisplay.textContent = `Round ${index + 1} / ${roundMovies.length}`;
  scoreDisplay.textContent = `Score: ${score}`;
  updateLivesDisplay();
  player.loadVideoById(roundMovies[index].videoId);
  guessInput.value = "";
  feedbackMsg.textContent = "";
  guessInput.focus();
}

function showGameOver() {
  if (!statsRecorded) {
    statsRecorded = true;
    if (typeof recordUserStats === 'function') {
      recordUserStats(score, genreParam);
    }
  }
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
  triesLeft = MAX_TRIES;
  saveGameState();
  if (currentRound < roundMovies.length) {
    loadRound(currentRound, true);
  } else {
    showGameOver();
  }
}

answerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (isTransitioning) return;

  hideSuggestions();
  const rawGuess = guessInput.value.trim();
  if (!rawGuess) return;

  const userGuess = normalizeTitle(rawGuess);
  const correctAnswer = normalizeTitle(roundMovies[currentRound].answer);
  const isMatch = isTokenFuzzyMatch(userGuess, correctAnswer);

  if (isMatch) {
    isTransitioning = true;
    setControlsDisabled(true);
    score++;
    scoreDisplay.textContent = `Score: ${score}`;
    feedbackMsg.style.color = "#4ade80";
    feedbackMsg.textContent = `Benar! (${roundMovies[currentRound].answer})`;
    
    setTimeout(nextRound, 1500);
  } else {
    triesLeft--;
    updateLivesDisplay();
    saveGameState();

    if (triesLeft <= 0) {
      isTransitioning = true;
      setControlsDisabled(true);
      const correctTitle = roundMovies[currentRound].answer.toUpperCase();
      feedbackMsg.style.color = "#f87171";
      feedbackMsg.textContent = `Kesempatan habis! Jawabannya: ${correctTitle}`;
      setTimeout(nextRound, 1800);
    } else {
      feedbackMsg.style.color = "#f87171";
      feedbackMsg.textContent = `Salah! Sisa ${triesLeft} kesempatan lagi.`;
      guessInput.value = "";
      guessInput.focus();
    }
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
