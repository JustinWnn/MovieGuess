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