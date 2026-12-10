const API_KEY = '7357eb72a10e8c8e33e558ac4cf6a8c9';
const BASE_URL = 'https://api.themoviedb.org/3';
const TOTAL_ROUNDS = 7;
const ROUND_DURATION = 30;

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

const STOP_WORDS = new Set(['the', 'of', 'and', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'with', 'by']);

const params = new URLSearchParams(window.location.search);
const roomCode = (params.get('room') || '').toUpperCase();

const roomCodeDisplay = document.getElementById('room-code-display');
const copyRoomBtn = document.getElementById('copy-room-btn');
const roomMetaDisplay = document.getElementById('room-meta-display');
const playersCountLabel = document.getElementById('players-count-label');
const playersList = document.getElementById('players-list');
const leaveRoomBtn = document.getElementById('leave-room-btn');

const partyRoundDisplay = document.getElementById('party-round-display');
const ptsHintDisplay = document.getElementById('pts-hint-display');
const timelineFill = document.getElementById('timeline-fill');
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyTitle = document.getElementById('lobby-title');
const lobbySubtitle = document.getElementById('lobby-subtitle');
const startPartyBtn = document.getElementById('start-party-btn');
const roundRevealOverlay = document.getElementById('round-reveal-overlay');
const revealMovieTitle = document.getElementById('reveal-movie-title');
const revealNextMsg = document.getElementById('reveal-next-msg');

const partyAnswerForm = document.getElementById('party-answer-form');
const partyGuessInput = document.getElementById('party-guess-input');
const partySuggestionsList = document.getElementById('party-suggestions-list');
const partySubmitBtn = document.getElementById('party-submit-btn');
const partyFeedbackMsg = document.getElementById('party-feedback-msg');

const partyResultModal = document.getElementById('party-result-modal');
const podiumList = document.getElementById('podium-list');
const partyPlayAgainBtn = document.getElementById('party-play-again-btn');
const partyHomeBtn = document.getElementById('party-home-btn');

const hostSettingsPanel = document.getElementById('host-settings-panel');

let backupPool = [];
let activeVideoIdLoaded = '';
let handlingVideoError = false;
let currentUser = null;
let roomData = null;
let isHost = false;
let player = null;
let isPlayerReady = false;
let activeRoundLoaded = -1;
let clipStart = 0;
let clipEnd = 0;
let clipConfigured = false;
let timerInterval = null;
let roundAdvancing = false;
let searchTimeout;
let highlightedIndex = -1;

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
      matrix[i][j] = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + cost);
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
  if (extractNumbers(userNorm) !== extractNumbers(answerNorm)) return false;
  const userWords = userNorm.split(' ').filter(Boolean);
  const answerWords = answerNorm.split(' ').filter(Boolean);
  if (userWords.length !== answerWords.length) return false;
  return userWords.every((uWord, idx) => {
    const aWord = answerWords[idx];
    if (uWord === aWord) return true;
    if (aWord.length < 5) return false;
    return getSimilarity(uWord, aWord) >= 0.8;
  });
}

function calculatePointsByElapsed(elapsedSec) {
  if (elapsedSec <= 5) return 1000;
  if (elapsedSec <= 10) return 750;
  if (elapsedSec <= 20) return 500;
  return 250;
}

function initYouTubePlayer() {
  if (player) return;
  player = new YT.Player('party-movie-video', {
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
        if (roomData && roomData.status === 'playing') {
          syncPlayingRound(roomData);
        }
      },
      onError: () => {
        handlePartyBrokenVideo();
      },
      onStateChange: (event) => {
        if (event.data === YT.PlayerState.PLAYING && !clipConfigured && roomData) {
          const duration = player.getDuration();
          if (duration > 0) {
            clipConfigured = true;
            if (roomData.mode === 'medium') {
              const mid = duration / 2;
              clipStart = Math.max(0, mid - 15);
              clipEnd = Math.min(duration, clipStart + 30);
              player.seekTo(clipStart, true);
            } else if (roomData.mode === 'hard' || roomData.mode === 'extreme') {
              const mid = duration / 2;
              clipStart = Math.max(0, mid - 5);
              clipEnd = Math.min(duration, clipStart + 10);
              player.seekTo(clipStart, true);
            } else {
              clipStart = 0;
              clipEnd = duration;
            }
          }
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

function renderPlayersSidebar(room) {
  const players = Array.isArray(room.players) ? room.players : [];
  playersCountLabel.textContent = `Players (${players.length} / ${room.max_players})`;
  playersList.innerHTML = '';

  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));

  sorted.forEach(p => {
    const hasGuessedCurrent = room.status === 'playing' && p.guessed_round === room.current_round;
    const card = document.createElement('div');
    card.className = `player-card ${hasGuessedCurrent ? 'guessed' : ''}`;

    const avatarDiv = document.createElement('div');
    avatarDiv.className = 'player-card-avatar';
    if (p.avatar_url) {
      avatarDiv.innerHTML = `<img src="${p.avatar_url}" alt="Avatar">`;
    } else {
      avatarDiv.textContent = (p.username || 'U').charAt(0);
    }

    const infoDiv = document.createElement('div');
    infoDiv.className = 'player-card-info';

    const nameRow = document.createElement('div');
    nameRow.className = 'player-name-row';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'player-name';
    nameSpan.textContent = p.username;
    nameRow.appendChild(nameSpan);

    if (p.is_host || p.username === room.host_username) {
      const hostTag = document.createElement('span');
      hostTag.className = 'host-badge';
      hostTag.textContent = 'Host';
      nameRow.appendChild(hostTag);
    }

    const scoreDiv = document.createElement('div');
    scoreDiv.className = 'player-score';
    scoreDiv.textContent = `${p.score || 0} pts ${hasGuessedCurrent ? '• Guessed ✓' : ''}`;

    infoDiv.appendChild(nameRow);
    infoDiv.appendChild(scoreDiv);

    card.appendChild(avatarDiv);
    card.appendChild(infoDiv);
    playersList.appendChild(card);
  });
}

async function handlePartyBrokenVideo() {
  if (!roomData || roomData.status !== 'playing' || handlingVideoError) return;
  handlingVideoError = true;

  partyFeedbackMsg.style.color = '#facc15';
  partyFeedbackMsg.textContent = 'Video unavailable in your region, switching movie...';

  if (isHost) {
    const rIdx = roomData.current_round || 0;
    const updatedMovies = [...(roomData.movies || [])];

    if (backupPool.length > 0) {
      updatedMovies[rIdx] = backupPool.shift();
      await db
        .from('party_rooms')
        .update({
          movies: updatedMovies,
          round_started_at: new Date().toISOString()
        })
        .eq('room_code', roomCode);
    } else {
      await advanceToRevealOrNext();
    }
  }
}

async function fetchPartyMovies(mode, genre) {
  const isAnime = genre === 'anime';
  const endpointType = isAnime ? 'tv' : 'movie';
  const genreQuery = isAnime
    ? '&with_genres=16&with_original_language=ja'
    : (genreMap[genre] ? `&with_genres=${genreMap[genre]}` : '');
  const selectedGenreId = genreMap[genre];

  const usedIds = new Set();
  const pool = [];
  const targetPool = TOTAL_ROUNDS + 6;

  for (let attempt = 0; attempt < 6 && pool.length < targetPool; attempt++) {
    let url = '';
    if (mode === 'extreme') {
      const page = Math.floor(Math.random() * 20) + 1;
      url = `${BASE_URL}/discover/${endpointType}?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=100&page=${page}${genreQuery}`;
    } else if (isAnime) {
      const page = Math.floor(Math.random() * 10) + 1;
      url = `${BASE_URL}/discover/tv?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=500&page=${page}${genreQuery}`;
    } else {
      const page = Math.floor(Math.random() * 6) + 1;
      url = `${BASE_URL}/discover/movie?api_key=${API_KEY}&language=en-US&sort_by=vote_count.desc&vote_count.gte=2500&page=${page}${genreQuery}`;
    }

    const res = await fetch(url);
    const data = await res.json();
    const candidates = (data.results || []).sort(() => Math.random() - 0.5);

    for (const item of candidates) {
      if (pool.length >= targetPool) break;
      if (usedIds.has(item.id)) continue;
      if (isAnime && (item.original_language !== 'ja' || !item.genre_ids?.includes(16))) continue;
      if (!isAnime && selectedGenreId && !item.genre_ids?.includes(selectedGenreId)) continue;
      usedIds.add(item.id);

      const title = isAnime ? item.name : item.title;
      if (!title) continue;

      const vRes = await fetch(`${BASE_URL}/${endpointType}/${item.id}/videos?api_key=${API_KEY}`);
      const vData = await vRes.json();
      const yt = (vData.results || []).filter(v => v.site === 'YouTube');
      const clip =
        yt.find(v => v.type === 'Trailer' && v.official) ||
        yt.find(v => v.type === 'Trailer') ||
        yt.find(v => v.type === 'Opening Credits') ||
        yt.find(v => v.type === 'Teaser') ||
        yt.find(v => v.type === 'Clip');

      if (clip) {
        const oembed = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${clip.key}&format=json`);
        if (oembed.ok) {
          pool.push({ id: item.id, videoId: clip.key, answer: title });
        }
      }
    }
  }
  return pool;
}

function startRoundTimer(room) {
  if (timerInterval) clearInterval(timerInterval);
  const startMs = new Date(room.round_started_at).getTime();

  timerInterval = setInterval(async () => {
    const elapsedSec = Math.max(0, (Date.now() - startMs) / 1000);
    const pct = Math.min(100, (elapsedSec / ROUND_DURATION) * 100);
    timelineFill.style.width = `${pct}%`;

    const currentPts = calculatePointsByElapsed(elapsedSec);
    ptsHintDisplay.textContent = `Current Reward: +${currentPts} pts (${Math.max(0, Math.ceil(ROUND_DURATION - elapsedSec))}s)`;

    if (isPlayerReady && clipConfigured && clipEnd > 0) {
      if (player.getPlayerState() === YT.PlayerState.PLAYING && player.getCurrentTime() >= clipEnd) {
        player.seekTo(clipStart, true);
      }
    }

    const players = Array.isArray(roomData.players) ? roomData.players : [];
    const everyoneGuessed = players.length > 0 && players.every(p => p.guessed_round === roomData.current_round);

    if ((elapsedSec >= ROUND_DURATION || everyoneGuessed) && isHost && !roundAdvancing) {
      roundAdvancing = true;
      clearInterval(timerInterval);
      await advanceToRevealOrNext();
    }
  }, 200);
}

async function advanceToRevealOrNext() {
  const movie = roomData.movies[roomData.current_round];
  await db
    .from('party_rooms')
    .update({ status: 'reveal' })
    .eq('room_code', roomCode);

  setTimeout(async () => {
    const nextIdx = roomData.current_round + 1;
    if (nextIdx < roomData.movies.length) {
      await db
        .from('party_rooms')
        .update({
          status: 'playing',
          current_round: nextIdx,
          round_started_at: new Date().toISOString()
        })
        .eq('room_code', roomCode);
    } else {
      await db
        .from('party_rooms')
        .update({ status: 'finished' })
        .eq('room_code', roomCode);
    }
  }, 3000);
}

function syncPlayingRound(room) {
  lobbyOverlay.style.display = 'none';
  roundRevealOverlay.style.display = 'none';
  partyResultModal.classList.remove('active');

  const movies = room.movies || [];
  const rIdx = room.current_round || 0;
  const currentMovie = movies[rIdx];
  partyRoundDisplay.textContent = `ROUND ${rIdx + 1} / ${movies.length}`;

  const me = (room.players || []).find(p => p.username === currentUser);
  const alreadyGuessed = (me && me.guessed_round === rIdx) || localGuessedRound === rIdx;

  partyGuessInput.disabled = alreadyGuessed;
  partySubmitBtn.disabled = alreadyGuessed;

  if (currentMovie && isPlayerReady && (activeRoundLoaded !== rIdx || activeVideoIdLoaded !== currentMovie.videoId)) {
    activeRoundLoaded = rIdx;
    activeVideoIdLoaded = currentMovie.videoId;
    handlingVideoError = false;
    roundAdvancing = false;
    clipConfigured = false;
    partyGuessInput.value = '';
    partyFeedbackMsg.textContent = '';
    player.loadVideoById(currentMovie.videoId);
    if (!alreadyGuessed) partyGuessInput.focus();
  }

  startRoundTimer(room);
}

const customModeSelect = document.getElementById('custom-mode-select');
const modeTrigger = document.getElementById('mode-trigger');
const modeMenu = document.getElementById('mode-menu');

const customGenreSelect = document.getElementById('custom-genre-select');
const genreTrigger = document.getElementById('genre-trigger');
const genreMenu = document.getElementById('genre-menu');

function syncCustomSelectUI(triggerEl, menuEl, value) {
  const items = menuEl.querySelectorAll('li');
  let label = value;
  items.forEach(li => {
    const isMatch = li.getAttribute('data-value') === value;
    li.classList.toggle('active', isMatch);
    if (isMatch) label = li.textContent;
  });
  triggerEl.innerHTML = `${label} &#9662;`;
}

modeTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  customGenreSelect.classList.remove('open');
  customModeSelect.classList.toggle('open');
});

genreTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  customModeSelect.classList.remove('open');
  customGenreSelect.classList.toggle('open');
});

modeMenu.querySelectorAll('li').forEach(li => {
  li.addEventListener('click', async () => {
    const val = li.getAttribute('data-value');
    customModeSelect.classList.remove('open');
    syncCustomSelectUI(modeTrigger, modeMenu, val);
    if (isHost && db) {
      await db.from('party_rooms').update({ mode: val }).eq('room_code', roomCode);
    }
  });
});

genreMenu.querySelectorAll('li').forEach(li => {
  li.addEventListener('click', async () => {
    const val = li.getAttribute('data-value');
    customGenreSelect.classList.remove('open');
    syncCustomSelectUI(genreTrigger, genreMenu, val);
    if (isHost && db) {
      await db.from('party_rooms').update({ genre: val }).eq('room_code', roomCode);
    }
  });
});

document.addEventListener('click', () => {
  customModeSelect.classList.remove('open');
  customGenreSelect.classList.remove('open');
});

function handleRoomUpdate(incomingRoom) {
  if (!incomingRoom) return;

  const mergedRoom = {
    ...(roomData || {}),
    ...incomingRoom,
    players: Array.isArray(incomingRoom.players) && incomingRoom.players.length > 0
      ? incomingRoom.players
      : (roomData && Array.isArray(roomData.players) ? roomData.players : []),
    movies: Array.isArray(incomingRoom.movies) && incomingRoom.movies.length > 0
      ? incomingRoom.movies
      : (roomData && Array.isArray(roomData.movies) ? roomData.movies : [])
  };

  roomData = mergedRoom;
  isHost = mergedRoom.host_username === currentUser;

  roomCodeDisplay.textContent = mergedRoom.room_code;
  roomMetaDisplay.textContent = `Mode: ${mergedRoom.mode} • Genre: ${mergedRoom.genre}`;
  renderPlayersSidebar(mergedRoom);

  const videoContainer = document.querySelector('.party-video-container');
  if (videoContainer) {
    videoContainer.classList.toggle('lobby-active', mergedRoom.status === 'waiting');
  }

  if (mergedRoom.status === 'waiting') {
    if (timerInterval) clearInterval(timerInterval);
    activeRoundLoaded = -1;
    localGuessedRound = -1;
    activeVideoIdLoaded = '';
    timelineFill.style.width = '0%';
    partyRoundDisplay.textContent = 'LOBBY';
    lobbyOverlay.style.display = 'flex';
    roundRevealOverlay.style.display = 'none';
    partyResultModal.classList.remove('active');
    partyGuessInput.disabled = true;
    partySubmitBtn.disabled = true;

    syncCustomSelectUI(modeTrigger, modeMenu, mergedRoom.mode || 'easy');
    syncCustomSelectUI(genreTrigger, genreMenu, mergedRoom.genre || 'all');

    if (isHost) {
      lobbyTitle.textContent = 'You are the Host!';
      lobbySubtitle.textContent = 'Adjust difficulty or genre below, then start the game.';
      hostSettingsPanel.style.display = 'flex';
      startPartyBtn.style.display = 'inline-block';
    } else {
      lobbyTitle.textContent = 'Waiting for Host to Start...';
      lobbySubtitle.textContent = 'Get ready! 30 seconds per round.';
      hostSettingsPanel.style.display = 'none';
      startPartyBtn.style.display = 'none';
    }
  } else if (mergedRoom.status === 'playing') {
    syncPlayingRound(mergedRoom);
  } else if (mergedRoom.status === 'reveal') {
    if (timerInterval) clearInterval(timerInterval);
    partyGuessInput.disabled = true;
    partySubmitBtn.disabled = true;
    partySuggestionsList.classList.remove('active');

    const rIdx = mergedRoom.current_round || 0;
    const movie = (mergedRoom.movies || [])[rIdx];
    const me = (mergedRoom.players || []).find(p => p.username === currentUser);
    const didAnswer = me && me.guessed_round === rIdx;

    revealMovieTitle.textContent = movie ? movie.answer.toUpperCase() : '';

    if (!didAnswer) {
      revealNextMsg.textContent = 'Time is up! Not answered (+0 pts)';
      partyFeedbackMsg.style.color = '#f87171';
      partyFeedbackMsg.textContent = 'Not answered! +0 pts';
    } else {
      revealNextMsg.textContent = 'Next round starting soon...';
    }

    roundRevealOverlay.style.display = 'flex';
  } else if (mergedRoom.status === 'finished') {
    if (timerInterval) clearInterval(timerInterval);
    if (isPlayerReady) player.stopVideo();
    partyGuessInput.disabled = true;
    partySubmitBtn.disabled = true;

    const sorted = [...(mergedRoom.players || [])].sort((a, b) => (b.score || 0) - (a.score || 0));
    podiumList.innerHTML = '';
    sorted.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = `podium-row ${idx === 0 ? 'top-1' : ''}`;
      row.innerHTML = `<span>#${idx + 1} ${p.username}</span><span>${p.score || 0} pts</span>`;
      podiumList.appendChild(row);
    });

    partyPlayAgainBtn.style.display = isHost ? 'block' : 'none';
    partyResultModal.classList.add('active');
  }
}

startPartyBtn.addEventListener('click', async () => {
  if (!isHost || !roomData) return;
  startPartyBtn.disabled = true;
  startPartyBtn.textContent = 'LOADING MOVIES...';

  const fetchedPool = await fetchPartyMovies(roomData.mode, roomData.genre);
  if (fetchedPool.length === 0) {
    alert('Failed to load movies. Try again.');
    startPartyBtn.disabled = false;
    startPartyBtn.textContent = 'START PARTY GAME';
    return;
  }

  const movies = fetchedPool.slice(0, TOTAL_ROUNDS);
  backupPool = fetchedPool.slice(TOTAL_ROUNDS);

  const resetPlayers = (roomData.players || []).map(p => ({
    ...p,
    score: 0,
    guessed_round: -1
  }));

  await db
    .from('party_rooms')
    .update({
      status: 'playing',
      current_round: 0,
      round_started_at: new Date().toISOString(),
      movies,
      players: resetPlayers
    })
    .eq('room_code', roomCode);

  startPartyBtn.disabled = false;
  startPartyBtn.textContent = 'START PARTY GAME';
});

partyPlayAgainBtn.addEventListener('click', async () => {
  if (!isHost || !roomData) return;
  const resetPlayers = (roomData.players || []).map(p => ({
    ...p,
    score: 0,
    guessed_round: -1
  }));
  await db
    .from('party_rooms')
    .update({
      status: 'waiting',
      current_round: 0,
      movies: [],
      players: resetPlayers
    })
    .eq('room_code', roomCode);
});

let localGuessedRound = -1;

partyAnswerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!roomData || roomData.status !== 'playing' || !currentUser || !db) return;

  partySuggestionsList.classList.remove('active');
  const rawGuess = partyGuessInput.value.trim();
  if (!rawGuess) return;

  const rIdx = roomData.current_round;
  if (localGuessedRound === rIdx) return;

  const currentMovie = roomData.movies[rIdx];
  if (!currentMovie) return;

  const isMatch = isTokenFuzzyMatch(normalizeTitle(rawGuess), normalizeTitle(currentMovie.answer));

  if (!isMatch) {
    partyFeedbackMsg.style.color = '#f87171';
    partyFeedbackMsg.textContent = 'Wrong movie title! Try again before time runs out!';
    partyGuessInput.value = '';
    partyGuessInput.focus();
    return;
  }

  localGuessedRound = rIdx;
  partyGuessInput.disabled = true;
  partySubmitBtn.disabled = true;

  const elapsedSec = Math.max(0, (Date.now() - new Date(roomData.round_started_at).getTime()) / 1000);
  const basePoints = calculatePointsByElapsed(elapsedSec);

  const { data: rpcRes, error: rpcErr } = await db.rpc('submit_party_guess', {
    p_room_code: roomCode,
    p_username: currentUser,
    p_round: rIdx,
    p_base_points: basePoints
  });

  if (rpcErr || !rpcRes || !rpcRes.ok) {
    if (!rpcRes || rpcRes.reason !== 'already_guessed') {
      localGuessedRound = -1;
      partyGuessInput.disabled = false;
      partySubmitBtn.disabled = false;
    }
    return;
  }

  if (Array.isArray(rpcRes.players)) {
    roomData.players = rpcRes.players;
    renderPlayersSidebar(roomData);
  }

  const rankLabel = rpcRes.rank === 1
    ? '1st to answer!'
    : `#${rpcRes.rank} (-${rpcRes.penalty} speed penalty)`;

  partyFeedbackMsg.style.color = '#4ade80';
  partyFeedbackMsg.textContent = `Correct! +${rpcRes.earned} pts (${rankLabel})`;
});

async function fetchPartySuggestions(query) {
  if (query.length < 2) {
    partySuggestionsList.classList.remove('active');
    return;
  }

  try {
    const isAnime = roomData && roomData.genre === 'anime';
    const searchEndpoint = isAnime ? 'tv' : 'movie';
    const cleanQuery = query.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const rawWords = cleanQuery.toLowerCase().split(' ').filter(Boolean);
    const significantWords = rawWords.filter(w => !STOP_WORDS.has(w) && w.length >= 2);
    const searchTerms = new Set([cleanQuery]);
    significantWords.forEach(w => searchTerms.add(w));

    const requests = Array.from(searchTerms).map(term =>
      fetch(`${BASE_URL}/search/${searchEndpoint}?api_key=${API_KEY}&language=en-US&query=${encodeURIComponent(term)}&page=1`)
        .then(res => res.json())
        .then(data => data.results || [])
        .catch(() => [])
    );

    const allResults = (await Promise.all(requests)).flat();
    const uniqueMap = new Map();
    allResults.forEach(m => {
      if (m && m.id && !uniqueMap.has(m.id)) {
        if (!isAnime || (m.original_language === 'ja' && Array.isArray(m.genre_ids) && m.genre_ids.includes(16))) {
          uniqueMap.set(m.id, m);
        }
      }
    });

    const normQueryWords = (significantWords.length > 0 ? significantWords : rawWords).map(stemWord);
    const scored = Array.from(uniqueMap.values()).map(item => {
      const displayTitle = isAnime ? item.name : item.title;
      const normTitleWords = normalizeTitle(displayTitle).split(' ');
      const matchCount = normQueryWords.filter(qw =>
        normTitleWords.some(tw => tw.startsWith(qw) || (qw.length >= 5 && getSimilarity(qw, tw) >= 0.8))
      ).length;
      return { item, displayTitle, matchCount };
    });

    const filtered = scored.filter(i => i.matchCount > 0);
    const pool = filtered.length > 0 ? filtered : scored;
    pool.sort((a, b) => (b.matchCount !== a.matchCount ? b.matchCount - a.matchCount : (b.item.popularity || 0) - (a.item.popularity || 0)));

    partySuggestionsList.innerHTML = '';
    highlightedIndex = -1;
    pool.slice(0, 6).forEach(({ item, displayTitle }) => {
      const li = document.createElement('li');
      const rawDate = isAnime ? item.first_air_date : item.release_date;
      const year = rawDate ? rawDate.split('-')[0] : '';
      li.innerHTML = `<span>${displayTitle}</span><span>${year}</span>`;
      li.addEventListener('click', () => {
        partyGuessInput.value = displayTitle;
        partySuggestionsList.classList.remove('active');
        partyGuessInput.focus();
      });
      partySuggestionsList.appendChild(li);
    });

    partySuggestionsList.classList.toggle('active', pool.length > 0);
  } catch (e) {
    partySuggestionsList.classList.remove('active');
  }
}

partyGuessInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => fetchPartySuggestions(partyGuessInput.value.trim()), 250);
});

copyRoomBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(window.location.href);
  copyRoomBtn.textContent = 'Copied!';
  setTimeout(() => { copyRoomBtn.textContent = 'Copy Invite Link'; }, 2000);
});

let isLeavingRoom = false;

async function handleLeaveRoom(redirect = true) {
  if (isLeavingRoom) return;
  isLeavingRoom = true;

  if (!roomCode || !currentUser || !db) {
    if (redirect) window.location.href = 'index.html';
    return;
  }

  try {
    const { data: latestRoom } = await db
      .from('party_rooms')
      .select('host_username, players')
      .eq('room_code', roomCode)
      .maybeSingle();

    if (latestRoom) {
      const currentPlayers = Array.isArray(latestRoom.players) ? latestRoom.players : [];
      const remainingPlayers = currentPlayers.filter(p => p.username !== currentUser);

      if (remainingPlayers.length === 0) {
        await db
          .from('party_rooms')
          .delete()
          .eq('room_code', roomCode);
      } else {
        const newHost = remainingPlayers.some(p => p.is_host)
          ? latestRoom.host_username
          : remainingPlayers[0].username;

        const updatedPlayers = remainingPlayers.map(p => ({
          ...p,
          is_host: p.username === newHost
        }));

        await db
          .from('party_rooms')
          .update({
            host_username: newHost,
            players: updatedPlayers
          })
          .eq('room_code', roomCode);
      }
    }
  } catch (e) {
  }

  if (redirect) {
    window.location.href = 'index.html';
  }
}

function sendLeaveKeepalive() {
  if (isLeavingRoom || !roomData || !currentUser || typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_ANON_KEY === 'undefined') return;
  isLeavingRoom = true;

  const remainingPlayers = (roomData.players || []).filter(p => p.username !== currentUser);
  const headers = {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=minimal'
  };

  if (remainingPlayers.length === 0) {
    fetch(`${SUPABASE_URL}/rest/v1/party_rooms?room_code=eq.${encodeURIComponent(roomCode)}`, {
      method: 'DELETE',
      headers,
      keepalive: true
    });
  } else {
    const newHost = remainingPlayers.some(p => p.is_host)
      ? roomData.host_username
      : remainingPlayers[0].username;

    const updatedPlayers = remainingPlayers.map(p => ({
      ...p,
      is_host: p.username === newHost
    }));

    fetch(`${SUPABASE_URL}/rest/v1/party_rooms?room_code=eq.${encodeURIComponent(roomCode)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        host_username: newHost,
        players: updatedPlayers
      }),
      keepalive: true
    });
  }
}

leaveRoomBtn.addEventListener('click', () => handleLeaveRoom(true));
partyHomeBtn.addEventListener('click', () => handleLeaveRoom(true));
window.addEventListener('pagehide', sendLeaveKeepalive);

async function initPartyRoom() {
  currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (!currentUser) {
    alert('Please create an account or sign in first to join a Party!');
    window.location.href = 'index.html';
    return;
  }

  if (!roomCode || !db) {
    window.location.href = 'index.html';
    return;
  }

  const { data: room, error } = await db
    .from('party_rooms')
    .select('*')
    .eq('room_code', roomCode)
    .maybeSingle();

  if (error || !room) {
    alert('Room not found!');
    window.location.href = 'index.html';
    return;
  }

  const players = Array.isArray(room.players) ? room.players : [];
  const existingPlayer = players.find(p => p.username === currentUser);

  if (!existingPlayer) {
    if (players.length >= room.max_players) {
      alert('Room is already full!');
      window.location.href = 'index.html';
      return;
    }

    const updatedPlayers = [
      ...players,
      {
        username: currentUser,
        avatar_url: getCurrentAvatar() || '',
        score: 0,
        is_host: false,
        guessed_round: -1
      }
    ];

    const { data: updatedRoom } = await db
      .from('party_rooms')
      .update({ players: updatedPlayers })
      .eq('room_code', roomCode)
      .select()
      .single();

    handleRoomUpdate(updatedRoom || { ...room, players: updatedPlayers });
  } else {
    handleRoomUpdate(room);
  }

  db.channel(`party-${roomCode}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'party_rooms', filter: `room_code=eq.${roomCode}` },
      (payload) => {
        if (payload.new) {
          handleRoomUpdate(payload.new);
        }
      }
    )
    .subscribe();
}

initPartyRoom();
