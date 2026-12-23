const genres = [
  ['Action', '⚡'],
  ['Comedy', '◕'],
  ['Drama', '◒'],
  ['Horror', '☾'],
  ['Romance', '♡'],
  ['Sci-fi', '◌'],
  ['Thriller', '◈'],
  ['Animation', '✦'],
  ['Documentary', '▤'],
];

function makePosterSvg(title, year, genre, color) {
  const safeTitle = String(title).replace(/[&<>"']/g, '');
  const safeGenre = String(genre).replace(/[&<>"']/g, '');
  const safeColor = /^#[0-9a-fA-F]{3,6}$/.test(color || '') ? color : '#284b80';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 600'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='${safeColor}'/><stop offset='100%' stop-color='#090b14'/></linearGradient></defs><rect width='400' height='600' fill='url(%23g)'/><circle cx='320' cy='110' r='130' fill='rgba(255,255,255,0.08)'/><circle cx='80' cy='480' r='160' fill='rgba(120,215,255,0.08)'/><text x='28' y='470' fill='#ffffff' font-family='Georgia,serif' font-size='38' font-weight='bold'>${safeTitle.slice(0, 18)}</text><text x='28' y='515' fill='rgba(255,255,255,0.75)' font-family='monospace' font-size='18'>${safeGenre.toUpperCase()} · ${year}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const fallbackMovies = [
  ['peddi', 'Peddi', 2026, 'Telugu', 'Action', '—', '#a74e35', 'Available soon'],
  ['irumudi', 'Irumudi', 2026, 'Telugu', 'Thriller', '—', '#344c72', 'Available soon'],
  ['vrushakarma', 'Vrushakarma', 2026, 'Telugu', 'Action', '—', '#a58b2c', 'Available soon'],
  ['dacoit', 'Dacoit: A Love Story', 2026, 'Telugu', 'Romance', '—', '#6e3158', 'Available soon'],
  ['mahendragiri', 'Mahendragiri Varahi', 2026, 'Telugu', 'Thriller', '—', '#20465e', 'Available soon'],
  ['newton', 'Newton’s 3rd Law', 2026, 'Telugu', 'Drama', '—', '#83482b', 'Available soon'],
  ['dhurandhar', 'Dhurandhar: The Revenge', 2026, 'Hindi · Telugu dubbed', 'Action', '—', '#76252a', 'Available soon'],
  ['ramayana', 'Ramayana: Part 1', 2026, 'Hindi · Telugu dubbed', 'Action', '—', '#644a27', 'Available soon'],
  ['hanuman', 'Hanuman Ansh', 2026, 'Hindi · Telugu dubbed', 'Action', '—', '#b54723', 'Available soon'],
  ['cocktail', 'Cocktail 2', 2026, 'Hindi · Telugu dubbed', 'Romance', '—', '#9d5268', 'Available soon'],
  ['mirzapur', 'Mirzapur: The Movie', 2026, 'Hindi · Telugu dubbed', 'Thriller', '—', '#42335b', 'Available soon'],
  ['karuppu', 'Karuppu', 2026, 'Tamil · Telugu dubbed', 'Drama', '—', '#655343', 'Available soon'],
  ['vishwanath', 'Vishwanath & Sons', 2026, 'Tamil · Telugu dubbed', 'Drama', '—', '#2f604f', 'Available soon'],
  ['jailer', 'Jailer 2', 2026, 'Tamil · Telugu dubbed', 'Action', '—', '#222d3f', 'Available soon'],
  ['bethlehem', 'Bethlehem Kudumba Unit', 2026, 'Malayalam · Telugu dubbed', 'Comedy', '—', '#4b617e', 'Available soon'],
  ['war2', 'War 2', 2025, 'Hindi · Telugu dubbed', 'Action', '6.1', '#4e546c', 'Netflix'],
  ['kannappa', 'Kannappa', 2025, 'Telugu', 'Drama', '5.6', '#785037', 'Prime Video'],
  ['thandel', 'Thandel', 2025, 'Telugu', 'Romance', '6.7', '#476081', 'Netflix'],
  ['mad2', 'MAD Square', 2025, 'Telugu', 'Comedy', '6.0', '#823f5b', 'Netflix'],
].map(([id, title, year, language, genre, rating, color, ott]) => ({
  id,
  title,
  year,
  language,
  genre,
  genres: [genre],
  rating,
  color,
  ott,
  poster: makePosterSvg(title, year, genre, color),
  imdb: `https://www.imdb.com/find/?q=${encodeURIComponent(title)}&s=tt`,
}));

const PACING_GENRES = {
  'Slow burn': new Set(['Drama', 'Documentary', 'Romance', 'Sci-fi']),
  Balanced: new Set(genres.map(([name]) => name)),
  'Edge of seat': new Set(['Action', 'Thriller', 'Horror', 'Sci-fi']),
};

const languageCode = {
  All: 'all',
  Telugu: 'te',
  'Telugu dubbed': 'dubbed',
  Hindi: 'hi',
  Tamil: 'ta',
  Malayalam: 'ml',
};

const $ = (s) => document.querySelector(s);

function readStorage(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '');
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function safeHttpUrl(raw) {
  if (!raw) return '';
  if (raw.startsWith('data:image/svg+xml')) return raw;
  try {
    const u = new URL(raw, window.location.origin);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

const movieCache = new Map();
function cacheMovies(list) {
  for (const m of list) {
    if (m && m.id) movieCache.set(m.id, m);
  }
}

cacheMovies(fallbackMovies);
const persistedLibrary = readStorage('cinema-movie-cache', []);
if (Array.isArray(persistedLibrary)) cacheMovies(persistedLibrary);

let movies = [...fallbackMovies];
let dubbedPool = [];
let selected = [];
let shown = [];
let activeLanguage = 'All';
let activeType = 'all';
let activeOtt = 'all';
let activeCategory = 'all';
let activePacing = 'Balanced';
let activeEra = 'Current';
let searchTerm = '';
let searchTimer = null;
let currentPage = 1;
let totalPages = 1;
let isLiveMode = false;
let isSearching = false;
let isLoadingMore = false;
let activeAbort = null;
let recommendAbort = null;
let lastRecommendKey = '';
let lastRecommendPool = [];
let lastFocusedBeforeModal = null;

let favourites = readStorage('cinema-favourites', []);
let recent = readStorage('cinema-recent', []);
if (!Array.isArray(favourites)) favourites = [];
if (!Array.isArray(recent)) recent = [];

function persistLibraryCache() {
  const ids = new Set([...favourites, ...recent]);
  const snapshot = [...ids].map((id) => movieCache.get(id)).filter(Boolean);
  localStorage.setItem(userStorageKey('cinema-movie-cache'), JSON.stringify(snapshot));
}

const grid = $('#genre-grid');
const ranking = $('#ranking-list');
const help = $('#rank-help');
const recommend = $('#recommend-btn');

genres.forEach(([name, icon]) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'genre';
  const iconEl = document.createElement('span');
  iconEl.textContent = icon;
  const labelEl = document.createElement('b');
  labelEl.textContent = name;
  b.append(iconEl, labelEl);
  b.onclick = () => {
    selected = selected.includes(name) ? selected.filter((x) => x !== name) : [...selected, name];
    b.classList.toggle('selected', selected.includes(name));
    renderRanking();
  };
  grid.appendChild(b);
});

function moveGenre(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= selected.length) return;
  const next = [...selected];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  selected = next;
  renderRanking();
}

let dragIndex = null;
function renderRanking() {
  ranking.innerHTML = '';
  selected.forEach((name, i) => {
    const li = document.createElement('li');
    li.draggable = true;

    const num = document.createElement('small');
    num.textContent = `0${i + 1}`;
    const title = document.createElement('span');
    title.textContent = name;

    const actions = document.createElement('div');
    actions.className = 'rank-actions';

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'rank-move';
    up.textContent = '↑';
    up.disabled = i === 0;
    up.setAttribute('aria-label', `Move ${name} up`);
    up.onclick = () => moveGenre(i, -1);

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'rank-move';
    down.textContent = '↓';
    down.disabled = i === selected.length - 1;
    down.setAttribute('aria-label', `Move ${name} down`);
    down.onclick = () => moveGenre(i, 1);

    const handle = document.createElement('span');
    handle.className = 'drag';
    handle.setAttribute('aria-hidden', 'true');
    handle.textContent = '☷';

    actions.append(up, down, handle);
    li.append(num, title, actions);

    li.addEventListener('dragstart', () => {
      dragIndex = i;
      li.classList.add('dragging');
    });
    li.addEventListener('dragend', () => {
      li.classList.remove('dragging');
      dragIndex = null;
    });
    li.addEventListener('dragover', (e) => e.preventDefault());
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      if (dragIndex === null || dragIndex === i) return;
      moveGenre(dragIndex, i - dragIndex);
    });

    ranking.appendChild(li);
  });

  help.textContent =
    selected.length < 1
      ? 'Select at least 1 genre to unlock your matches.'
      : 'Your top-ranked genre has the highest weight. Drag or use arrows to reorder.';
  recommend.disabled = selected.length < 1;
}

function openTaste() {
  const panel = $('#taste');
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeTaste() {
  $('#taste').hidden = true;
}

$('#open-taste')?.addEventListener('click', openTaste);
$('#hero-taste')?.addEventListener('click', openTaste);
$('#close-taste')?.addEventListener('click', closeTaste);

document.querySelector('a[href="#discover"]')?.addEventListener('click', (e) => {
  const discover = $('#discover');
  if (discover && discover.hidden) {
    e.preventDefault();
    openTaste();
  }
});

document.querySelectorAll('.segmented').forEach((group) => {
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    group.querySelector('.active')?.classList.remove('active');
    btn.classList.add('active');
    if (group.id === 'pacing') activePacing = btn.dataset.value || 'Balanced';
    if (group.id === 'era') activeEra = btn.dataset.value || 'Current';
  });
});

$('#clear-ranking').addEventListener('click', () => {
  selected = [];
  shown = [];
  document.querySelectorAll('.genre.selected').forEach((el) => el.classList.remove('selected'));
  renderRanking();
  const discover = $('#discover');
  if (discover) discover.hidden = true;
});

recommend.addEventListener('click', async () => {
  closeTaste();
  await showRecommendations();
});

$('#shuffle').addEventListener('click', () => {
  if (selected.length >= 1) showRecommendations(true);
});

// Profile menu
const profileBtn = $('#profile-btn');
const profileMenu = $('#profile-menu');

function setProfileMenu(open) {
  profileMenu.hidden = !open;
  profileBtn.setAttribute('aria-expanded', String(open));
}

profileBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  setProfileMenu(profileMenu.hidden);
});

document.addEventListener('click', (e) => {
  if (!profileMenu.hidden && !e.target.closest('.profile-wrap')) {
    setProfileMenu(false);
  }
});

$('#menu-open-taste')?.addEventListener('click', () => {
  setProfileMenu(false);
  openTaste();
});

$('#menu-clear-recent')?.addEventListener('click', () => {
  recent = [];
  localStorage.setItem(userStorageKey('cinema-recent'), '[]');
  persistLibraryCache();
  renderLibrary();
  setProfileMenu(false);
});

$('#menu-clear-favs')?.addEventListener('click', () => {
  favourites = [];
  localStorage.setItem(userStorageKey('cinema-favourites'), '[]');
  persistLibraryCache();
  renderLibrary();
  renderShelves();
  if (shown.length) showRecommendations();
  setProfileMenu(false);
});

function setApiStatus(message = '') {
  const el = $('#api-status');
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
  } else {
    el.hidden = false;
    el.textContent = message;
  }
}

function setSearchLoading(loading) {
  isSearching = loading;
  $('#movie-search-wrap')?.classList.toggle('loading', loading);
  const loader = $('#search-loading');
  if (loader) loader.hidden = !loading || !searchTerm;
  if (loading && searchTerm) {
    $('#quick-results').hidden = false;
    $('#quick-results-count').textContent = `Searching for “${searchTerm}”…`;
  }
}

async function loadLatestMovies(query = '', page = 1, era = '', append = false) {
  if (activeAbort) activeAbort.abort();
  activeAbort = new AbortController();

  if (query) setSearchLoading(true);
  if (append) {
    isLoadingMore = true;
    const moreBtn = $('#load-more-btn');
    if (moreBtn) {
      moreBtn.disabled = true;
      moreBtn.textContent = 'Loading more movies…';
    }
  }

  try {
    const params = new URLSearchParams({
      language: languageCode[activeLanguage] || 'all',
      type: activeType,
      ott: activeOtt,
      genre: activeCategory,
      page: String(page),
    });
    if (query) params.set('query', query);
    if (era) params.set('era', era);

    const response = await fetch(`/api/movies?${params}`, { signal: activeAbort.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Service unavailable (${response.status})`);
    }

    if (Array.isArray(data.movies)) {
      isLiveMode = true;
      if (append) {
        const merged = [...movies, ...data.movies];
        movies = [...new Map(merged.map((m) => [m.id, m])).values()];
      } else {
        movies = data.movies;
      }
      cacheMovies(movies);
      currentPage = data.page || page;
      totalPages = data.totalPages || 1;
      setApiStatus('');
      setSearchLoading(false);
      renderShelves();
      renderQuickResults();
      renderLibrary();
      renderPagination();
      refreshHeroSlides();
      if (shown.length && !searchTerm) {
        const preferences = selected.length ? selected : ['Action', 'Drama', 'Thriller'];
        const pool = lastRecommendPool.length ? lastRecommendPool : [...movies, ...movieCache.values()];
        renderRecommendationsList(pool, preferences);
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    setSearchLoading(false);
    if (!append) {
      isLiveMode = false;
      totalPages = 1;
      currentPage = 1;
      renderPagination();
    }
    setApiStatus(`${err.message}. Showing curated catalog.`);
  } finally {
    isLoadingMore = false;
    const moreBtn = $('#load-more-btn');
    if (moreBtn) {
      moreBtn.disabled = false;
      moreBtn.innerHTML = 'Show more movies <span>↓</span>';
    }
  }
}

$('#language-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  activeLanguage = btn.dataset.language || 'All';
  document.querySelectorAll('#language-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  currentPage = 1;

  movies = [];
  setApiStatus(`Loading ${activeLanguage === 'All' ? 'all' : activeLanguage} titles…`);
  renderShelves();
  renderQuickResults();
  loadLatestMovies(searchTerm, 1);
  if (!searchTerm) {
    $('#catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

$('#media-tabs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  activeType = btn.dataset.type || 'all';
  document.querySelectorAll('#media-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  currentPage = 1;

  movies = [];
  setApiStatus('Loading titles…');
  renderShelves();
  renderQuickResults();
  loadLatestMovies(searchTerm, 1);
  if (!searchTerm) {
    $('#catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

$('#ott-tabs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  activeOtt = btn.dataset.ott || 'all';
  document.querySelectorAll('#ott-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  currentPage = 1;

  movies = [];
  setApiStatus(activeOtt === 'all' ? 'Loading all OTT titles…' : `Loading ${btn.textContent} titles…`);
  renderShelves();
  renderQuickResults();
  loadLatestMovies(searchTerm, 1);
  if (!searchTerm) {
    $('#catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

$('#category-tabs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  activeCategory = btn.dataset.category || 'all';
  document.querySelectorAll('#category-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  currentPage = 1;

  movies = [];
  setApiStatus(activeCategory === 'all' ? 'Loading all categories…' : `Loading ${activeCategory} titles…`);
  renderShelves();
  renderQuickResults();
  loadLatestMovies(searchTerm, 1);
  if (!searchTerm) {
    $('#catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

$('#movie-search-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  searchTerm = $('#movie-search').value.trim().toLowerCase();
  currentPage = 1;
  clearTimeout(searchTimer);
  if (!searchTerm) {
    $('#movie-search').focus();
    return;
  }
  setSearchLoading(true);
  renderQuickResults();
  renderShelves();
  loadLatestMovies(searchTerm, 1);
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

$('#movie-search').addEventListener('input', (e) => {
  searchTerm = e.target.value.trim().toLowerCase();
  currentPage = 1;
  clearTimeout(searchTimer);
  if (!searchTerm) {
    setSearchLoading(false);
    renderQuickResults();
    renderShelves();
    loadLatestMovies('', 1);
    return;
  }
  setSearchLoading(true);
  renderQuickResults();
  renderShelves();
  searchTimer = setTimeout(() => loadLatestMovies(searchTerm, 1), 200);
});

$('#clear-search').addEventListener('click', () => {
  $('#movie-search').value = '';
  searchTerm = '';
  currentPage = 1;
  setSearchLoading(false);
  renderQuickResults();
  renderShelves();
  loadLatestMovies('', 1);
});

$('#load-more-btn')?.addEventListener('click', () => {
  if (isLoadingMore || !isLiveMode || currentPage >= totalPages) return;
  loadLatestMovies(searchTerm, currentPage + 1, activeEra !== 'Current' ? activeEra : '', true);
});

function ottBrandClass(name = '') {
  const n = name.toLowerCase();
  if (n.includes('netflix')) return 'netflix';
  if (n.includes('prime') || n.includes('amazon')) return 'prime';
  if (n.includes('hotstar') || n.includes('disney') || n.includes('jio')) return 'hotstar';
  if (n.includes('aha')) return 'aha';
  if (n.includes('zee')) return 'zee5';
  if (n.includes('sony')) return 'sonyliv';
  return '';
}

function ottPlatformUrl(providerName = '', movieTitle = '') {
  const n = providerName.toLowerCase();
  const q = encodeURIComponent(movieTitle);
  if (n.includes('netflix')) return `https://www.netflix.com/search?q=${q}`;
  if (n.includes('prime') || n.includes('amazon')) return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`;
  if (n.includes('hotstar') || n.includes('disney') || n.includes('jio')) {
    return `https://www.hotstar.com/in/explore?search_query=${q}`;
  }
  if (n.includes('aha')) return `https://www.aha.video/search?q=${q}`;
  if (n.includes('zee')) return `https://www.zee5.com/search?q=${q}`;
  if (n.includes('sony')) return `https://www.sonyliv.com/search/${q}`;
  if (n.includes('apple')) return `https://tv.apple.com/in/search?term=${q}`;
  if (n.includes('sun')) return `https://www.sunnxt.com/search?q=${q}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`${movieTitle} watch on ${providerName}`)}`;
}

function renderOttPills(container, ottRaw, ottProviders = [], movieTitle = '') {
  if (!container) return;
  container.innerHTML = '';

  const list =
    Array.isArray(ottProviders) && ottProviders.length
      ? ottProviders.slice(0, 3)
      : (ottRaw || '')
          .split('·')
          .map((p) => p.trim())
          .filter((p) => p && p !== 'Available soon')
          .slice(0, 3)
          .map((name) => ({ name, logo: '' }));

  if (!list.length) {
    const pill = document.createElement('span');
    pill.className = 'ott-pill soon';
    const dot = document.createElement('i');
    dot.className = 'ott-dot';
    pill.append(dot, document.createTextNode('Theatrical · OTT Soon'));
    container.appendChild(pill);
    return;
  }

  list.forEach(({ name, logo }) => {
    const pill = document.createElement('a');
    const brand = ottBrandClass(name);
    pill.className = brand ? `ott-pill ott-link ${brand}` : 'ott-pill ott-link';
    pill.href = ottPlatformUrl(name, movieTitle);
    pill.target = '_blank';
    pill.rel = 'noreferrer';
    pill.title = `Open ${movieTitle || 'title'} on ${name}`;
    pill.onclick = (e) => e.stopPropagation();

    const logoUrl = safeHttpUrl(logo);
    if (logoUrl) {
      const img = document.createElement('img');
      img.className = 'ott-logo';
      img.src = logoUrl;
      img.alt = `${name} logo`;
      img.onerror = () => img.remove();
      pill.appendChild(img);
    } else {
      const dot = document.createElement('i');
      dot.className = 'ott-dot';
      pill.appendChild(dot);
    }

    const arrow = document.createElement('span');
    arrow.className = 'ott-arrow';
    arrow.textContent = '↗';

    pill.append(document.createTextNode(name), arrow);
    container.appendChild(pill);
  });
}

function card(movie, match = 'Play trailer') {
  const c = $('#movie-template').content.cloneNode(true);
  const image = c.querySelector('.movie-image');
  const save = c.querySelector('.save-btn');
  const posterUrl = safeHttpUrl(movie.poster) || makePosterSvg(movie.title, movie.year, movie.genre, movie.color);
  const posterImg = c.querySelector('.poster-img');
  if (posterImg) {
    posterImg.src = posterUrl;
    posterImg.alt = `${movie.title} poster`;
    posterImg.onerror = () => {
      posterImg.onerror = null;
      posterImg.src = makePosterSvg(movie.title, movie.year, movie.genre, movie.color);
    };
  }
  image.dataset.title = movie.title;

  const langTag = document.createElement('span');
  langTag.className = 'poster-language';
  langTag.textContent = movie.language;

  const yearTag = document.createElement('span');
  yearTag.className = 'poster-year';
  yearTag.textContent = String(movie.year);

  image.prepend(langTag, yearTag);

  c.querySelector('.movie-score').textContent = movie.rating === '—' ? 'TMDB · New' : `TMDB ★ ${movie.rating}`;

  const meta = c.querySelector('.movie-meta');
  const kindLabel = movie.mediaType === 'tv' ? 'Web Series' : 'Movie';
  meta.textContent = `${movie.year} · ${kindLabel} · ${movie.genre} · `;
  const imdbUrl = safeHttpUrl(movie.imdb);
  if (imdbUrl) {
    const link = document.createElement('a');
    link.href = imdbUrl;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'IMDb ↗';
    meta.appendChild(link);
  }

  c.querySelector('h3').textContent = movie.title;
  c.querySelector('.movie-match').textContent = match;

  renderOttPills(c.querySelector('.movie-ott'), movie.ott, movie.ottProviders, movie.title);

  const isSaved = favourites.includes(movie.id);
  save.classList.toggle('saved', isSaved);
  save.textContent = isSaved ? '✓' : '+';
  save.setAttribute('aria-pressed', String(isSaved));
  save.setAttribute('aria-label', isSaved ? `Remove ${movie.title} from favourites` : `Add ${movie.title} to favourites`);
  save.onclick = (e) => {
    e.stopPropagation();
    toggleFavourite(movie.id);
  };

  const triggerTrailer = (e) => {
    e.stopPropagation();
    openTrailer(movie, e.currentTarget);
  };
  c.querySelector('.watch-btn').onclick = triggerTrailer;

  const cardEl = c.querySelector('.movie-card');
  if (cardEl) {
    cardEl.onclick = (e) => {
      if (e.target.closest('.save-btn, .watch-btn, a')) return;
      openMovieDetails(movie);
    };
  }

  return c;
}

function languagePriority(lang = '') {
  if (lang === 'Telugu') return 3;
  if (lang.includes('Telugu dubbed')) return 2;
  if (['Hindi', 'Tamil', 'Malayalam', 'Kannada'].some((l) => lang.startsWith(l))) return 1;
  return 0;
}

function normalizeFuzzy(str = '') {
  return str
    .toLowerCase()
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'e')
    .replace(/ii+/g, 'i')
    .replace(/oo+/g, 'o')
    .replace(/uu+/g, 'u');
}

function matchesQuery(movie, query) {
  if (!query) return true;
  const tokens = normalizeFuzzy(query).split(/\s+/).filter(Boolean);
  const haystack = normalizeFuzzy(
    `${movie.title} ${movie.genre} ${(movie.genres || []).join(' ')} ${movie.language} ${movie.year} ${movie.ott || ''}`
  );
  return tokens.every((tok) => haystack.includes(tok));
}

function visibleMovies(list = movies, preserveOrder = false) {
  const matchesLanguage = (m) =>
    activeLanguage === 'All' ||
    (activeLanguage === 'Telugu'
      ? m.language === 'Telugu'
      : activeLanguage === 'Telugu dubbed'
      ? m.language.includes('Telugu dubbed')
      : m.language.startsWith(activeLanguage));

  const matchesType = (m) => activeType === 'all' || (m.mediaType || 'movie') === activeType;
  const matchesCategory = (m) => {
    if (activeCategory === 'all') return true;
    const gList = Array.isArray(m.genres) && m.genres.length ? m.genres : [m.genre];
    return gList.includes(activeCategory);
  };
  const matchesOtt = (m) => {
    if (activeOtt === 'all') return true;
    const ottStr = (m.ott || '').toLowerCase();
    return ottBrandClass(ottStr) === activeOtt || ottStr.includes(activeOtt);
  };

  const filtered = list.filter(
    (m) =>
      matchesType(m) &&
      matchesCategory(m) &&
      (isLiveMode && !searchTerm ? true : matchesOtt(m)) &&
      (preserveOrder ? matchesLanguage(m) : (searchTerm || matchesLanguage(m)) && matchesQuery(m, searchTerm))
  );

  return preserveOrder
    ? filtered
    : filtered.sort((a, b) => languagePriority(b.language) - languagePriority(a.language));
}

function matchesEra(year) {
  const y = Number(year);
  if (!Number.isFinite(y)) return true;
  if (activeEra === 'Classic') return y < 2000;
  if (activeEra === 'Modern') return y >= 2000 && y <= 2015;
  return y >= 2016;
}

function scoreMovie(movie, preferences, jitter = false) {
  const movieGenres = Array.isArray(movie.genres) && movie.genres.length ? movie.genres : [movie.genre];
  let score = 0;

  // Higher weight for top-ranked genres
  preferences.forEach((pref, idx) => {
    if (movieGenres.includes(pref)) {
      score += Math.max(10, 40 - idx * 7);
    }
  });

  // Pacing bonus
  const pacingSet = PACING_GENRES[activePacing] || PACING_GENRES.Balanced;
  if (movieGenres.some((g) => pacingSet.has(g))) {
    score += 12;
  }

  // Era bonus
  if (matchesEra(movie.year)) {
    score += 15;
  }

  // Rating bonus
  const numRating = Number.parseFloat(movie.rating);
  if (Number.isFinite(numRating)) {
    score += numRating * 2;
  }

  // Telugu preference bonus when browsing All
  if (activeLanguage === 'All') {
    score += languagePriority(movie.language) * 10;
  }

  if (jitter) score += Math.random() * 6;
  return score;
}

function suggestions(shuffle = false) {
  const preferences = selected.length ? selected : ['Action', 'Drama', 'Thriller'];
  const pool = [...new Map([...movies, ...movieCache.values()].map((m) => [m.id, m])).values()];
  const filtered = visibleMovies(pool).filter((m) => {
    const movieGenres = Array.isArray(m.genres) && m.genres.length ? m.genres : [m.genre];
    return movieGenres.some((g) => preferences.includes(g));
  });

  return filtered
    .map((m) => ({ movie: m, score: scoreMovie(m, preferences, shuffle) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
}

function renderRecommendationsList(pool, preferences, shuffle = false) {
  const ranked = [...new Map(pool.map((m) => [m.id, m])).values()]
    .filter((m) => {
      const movieGenres = Array.isArray(m.genres) && m.genres.length ? m.genres : [m.genre];
      return movieGenres.some((g) => preferences.includes(g)) && matchesEra(m.year);
    })
    .map((m) => ({ movie: m, score: scoreMovie(m, preferences, shuffle) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  shown = ranked.map((r) => r.movie);
  const target = $('#movie-grid');
  target.innerHTML = '';

  if (!ranked.length) {
    $('#empty-state').style.display = 'block';
    return;
  }

  ranked.forEach(({ movie }, i) => {
    const pct = Math.max(72, 98 - i * 2);
    const c = card(movie, `${pct}% match · ${movie.genre} · ${movie.year}`);
    c.querySelector('.movie-card').style.animationDelay = `${i * 40}ms`;
    target.appendChild(c);
  });

  $('#empty-state').style.display = 'none';
}

async function showRecommendations(shuffle = false) {
  const discover = $('#discover');
  if (discover) discover.hidden = false;

  const preferences = selected.length ? selected : ['Action', 'Drama', 'Thriller'];
  const langParam = languageCode[activeLanguage] === 'dubbed' ? 'all' : languageCode[activeLanguage] || 'all';
  const recKey = `${preferences.join(',')}|${activeEra}|${activePacing}|${langParam}`;

  // Instant render from cached/local movies first (0ms)
  const initialPool = recKey === lastRecommendKey && lastRecommendPool.length
    ? lastRecommendPool
    : [...movies, ...movieCache.values()];

  renderRecommendationsList(initialPool, preferences, shuffle);
  requestAnimationFrame(() => {
    $('#discover').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // If shuffling same criteria and we already have fresh server results, no need to refetch
  if (shuffle && recKey === lastRecommendKey && lastRecommendPool.length) {
    return;
  }

  if (recommendAbort) recommendAbort.abort();
  recommendAbort = new AbortController();
  const shuffleBtn = $('#shuffle');
  if (shuffleBtn) shuffleBtn.textContent = '↻ Updating picks…';

  try {
    const params = new URLSearchParams({
      genres: preferences.join(','),
      era: activeEra,
      pacing: activePacing,
      language: langParam,
    });
    const res = await fetch(`/api/recommend?${params}`, { signal: recommendAbort.signal });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.movies) && data.movies.length) {
        cacheMovies(data.movies);
        lastRecommendKey = recKey;
        lastRecommendPool = data.movies;
        renderRecommendationsList(data.movies, preferences, shuffle);
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
  } finally {
    if (shuffleBtn) shuffleBtn.textContent = '↻ Refresh picks';
  }
}

function renderQuickResults() {
  const section = $('#quick-results');
  const target = $('#quick-results-grid');
  if (!searchTerm) {
    section.hidden = true;
    target.innerHTML = '';
    return;
  }
  // When live TMDB results are loaded for a search, don't drop actor/fuzzy matches via strict local filtering
  const matches = isLiveMode && !isSearching ? visibleMovies(movies, true) : visibleMovies();
  section.hidden = false;
  if (!isSearching) {
    $('#quick-results-count').textContent = matches.length
      ? `${matches.length} matching movie${matches.length === 1 ? '' : 's'}`
      : 'No matching movies';
  }
  target.innerHTML = '';
  matches.forEach((m) => target.appendChild(card(m, 'Watch trailer')));
}

function makeShelf(title, list, note) {
  const filtered = visibleMovies(list);
  if (!filtered.length) return;
  const shelf = document.createElement('section');
  shelf.className = 'category-shelf';

  const head = document.createElement('div');
  head.className = 'shelf-title';
  const h3 = document.createElement('h3');
  h3.textContent = title;

  const right = document.createElement('div');
  right.className = 'shelf-head-right';
  const span = document.createElement('span');
  span.textContent = note;

  const row = document.createElement('div');
  row.className = 'shelf-row';

  const controls = document.createElement('div');
  controls.className = 'carousel-controls';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'carousel-btn';
  prevBtn.textContent = '‹';
  prevBtn.setAttribute('aria-label', `Scroll ${title} left`);
  prevBtn.onclick = () => row.scrollBy({ left: -500, behavior: 'smooth' });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'carousel-btn';
  nextBtn.textContent = '›';
  nextBtn.setAttribute('aria-label', `Scroll ${title} right`);
  nextBtn.onclick = () => row.scrollBy({ left: 500, behavior: 'smooth' });

  controls.append(prevBtn, nextBtn);
  right.append(span, controls);
  head.append(h3, right);

  filtered.forEach((m) => row.appendChild(card(m)));

  shelf.append(head, row);
  $('#category-shelves').appendChild(shelf);
}

function renderShelves() {
  const target = $('#category-shelves');
  target.innerHTML = '';

  const basePool = isLiveMode ? movies : [...movies, ...fallbackMovies];
  const allKnown = [...new Map([...basePool, ...dubbedPool].map((m) => [m.id, m])).values()];

  if (activeLanguage === 'All' || activeLanguage === 'Telugu') {
    makeShelf(
      activeOtt === 'all' ? 'Telugu first · Featured & New' : `Telugu on ${activeOtt.toUpperCase()}`,
      allKnown.filter((m) => m.language === 'Telugu'),
      'Telugu preference'
    );
  }
  makeShelf('Popular Web Series', allKnown.filter((m) => m.mediaType === 'tv'), 'Binge-worthy series');

  const catalogPool = visibleMovies();
  if (!searchTerm) {
    const typeLabel = activeType === 'tv' ? 'web series' : activeType === 'movie' ? 'movies' : 'movies & series';
    const catLabel = activeCategory === 'all' ? '' : `${activeCategory} `;
    const ottLabel = activeOtt === 'all' ? '' : ` on ${activeOtt.toUpperCase()}`;
    makeShelf(
      `All ${activeLanguage === 'All' ? `${catLabel}${typeLabel}${ottLabel}` : `${activeLanguage} ${catLabel}${typeLabel}${ottLabel}`}`,
      catalogPool,
      `${catalogPool.length} titles`
    );

    if (activeCategory === 'all') {
      genres.forEach(([catName]) => {
        const listForCat = allKnown.filter((m) => {
          const gList = Array.isArray(m.genres) && m.genres.length ? m.genres : [m.genre];
          return gList.includes(catName);
        });
        makeShelf(catName, listForCat, `${catName} picks`);
      });
    }
  }

  if (activeLanguage === 'All' || activeLanguage === 'Telugu dubbed') {
    const dubbedList = dubbedPool.length
      ? dubbedPool
      : allKnown.filter((m) => m.language.includes('dubbed'));
    makeShelf('Telugu dubbed favourites', dubbedList, 'Real TMDB posters');
  }
  makeShelf('Recent 2025 picks', allKnown.filter((m) => m.year === 2025), '2025 highlights');
}

function renderPagination() {
  const moreWrap = $('#load-more-wrap');
  if (moreWrap) {
    moreWrap.hidden = !isLiveMode || currentPage >= totalPages || Boolean(searchTerm);
  }
  const nav = $('#pagination');
  if (!nav) return;
  nav.innerHTML = '';
  if (!isLiveMode || totalPages <= 1) return;

  const makeBtn = (label, page, disabled = false, active = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.disabled = disabled;
    if (active) b.classList.add('active');
    b.onclick = () => loadLatestMovies(searchTerm, page, activeEra !== 'Current' ? activeEra : '');
    return b;
  };

  nav.appendChild(makeBtn('← Prev', currentPage - 1, currentPage <= 1));

  const start = Math.max(1, currentPage - 2);
  const end = Math.min(totalPages, currentPage + 2);
  for (let p = start; p <= end; p++) {
    nav.appendChild(makeBtn(String(p), p, false, p === currentPage));
  }

  nav.appendChild(makeBtn('Next →', currentPage + 1, currentPage >= totalPages));
}

function toggleFavourite(id) {
  favourites = favourites.includes(id) ? favourites.filter((x) => x !== id) : [id, ...favourites];
  localStorage.setItem(userStorageKey('cinema-favourites'), JSON.stringify(favourites));
  persistLibraryCache();
  renderLibrary();
  renderShelves();
  renderQuickResults();
  if (shown.length) {
    const preferences = selected.length ? selected : ['Action', 'Drama', 'Thriller'];
    const pool = lastRecommendPool.length ? lastRecommendPool : [...movies, ...movieCache.values()];
    renderRecommendationsList(pool, preferences);
  }
}

async function openTrailer(movie, triggerEl = null) {
  lastFocusedBeforeModal = triggerEl || document.activeElement;
  recent = [movie.id, ...recent.filter((id) => id !== movie.id)].slice(0, 4);
  localStorage.setItem(userStorageKey('cinema-recent'), JSON.stringify(recent));
  persistLibraryCache();
  renderLibrary();

  const q = encodeURIComponent(`${movie.title} official trailer`);
  let key = null;
  try {
    if (movie.tmdbId) {
      const r = await fetch(`/api/trailer?id=${encodeURIComponent(String(movie.tmdbId))}&type=${encodeURIComponent(movie.mediaType || 'movie')}`);
      if (r.ok) {
        const data = await r.json();
        if (typeof data.key === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(data.key)) {
          key = data.key;
        }
      }
    }
  } catch {
    // Fallback to YouTube search link/embed
  }

  const frame = $('#trailer-frame');
  frame.innerHTML = '';
  const iframe = document.createElement('iframe');
  iframe.src = key
    ? `https://www.youtube.com/embed/${key}?autoplay=1&rel=0`
    : `https://www.youtube.com/embed?listType=search&list=${q}&autoplay=1&rel=0`;
  iframe.title = `${movie.title} trailer`;
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
  iframe.allowFullscreen = true;
  frame.appendChild(iframe);

  $('#trailer-youtube').href = `https://www.youtube.com/results?search_query=${q}`;
  const modal = $('#trailer-modal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  modal.querySelector('.modal-close')?.focus();
}

function closeTrailerModal() {
  const modal = $('#trailer-modal');
  if (!modal.classList.contains('open')) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  $('#trailer-frame').innerHTML = '';
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

document.querySelectorAll('[data-close-modal]').forEach((b) => {
  b.addEventListener('click', closeTrailerModal);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeTrailerModal();
    setProfileMenu(false);
  }
});

function renderLibrary() {
  const fill = (sel, ids, empty) => {
    const t = $(sel);
    t.innerHTML = '';
    const list = ids.map((id) => movieCache.get(id)).filter(Boolean);
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'library-empty';
      p.textContent = empty;
      t.appendChild(p);
      return;
    }
    list.forEach((m) => t.appendChild(card(m)));
  };

  fill('#recent-grid', recent, 'Trailers you play will appear here.');
  fill('#favorites-grid', favourites, 'Save movies you love for later.');
  $('#watchlist-count').textContent = String(favourites.length);
}

// Top Movie Spotlight Details
let spotlightAbort = null;

async function openMovieDetails(movie) {
  const section = $('#movie-spotlight');
  if (!section || !movie) return;

  const posterUrl = safeHttpUrl(movie.poster) || makePosterSvg(movie.title, movie.year, movie.genre, movie.color);
  const posterEl = $('#spotlight-poster');
  posterEl.src = posterUrl;
  posterEl.alt = `${movie.title} poster`;
  posterEl.onerror = () => {
    posterEl.onerror = null;
    posterEl.src = makePosterSvg(movie.title, movie.year, movie.genre, movie.color);
  };

  $('#spotlight-backdrop').style.backgroundImage = `url('${posterUrl}')`;
  const kindLabel = movie.mediaType === 'tv' ? 'WEB SERIES' : 'MOVIE';
  $('#spotlight-eyebrow').innerHTML = '';
  const dot = document.createElement('i');
  $('#spotlight-eyebrow').append(dot, document.createTextNode(` ${kindLabel} · ${movie.language.toUpperCase()}`));
  $('#spotlight-title').textContent = movie.title;

  const taglineEl = $('#spotlight-tagline');
  taglineEl.hidden = true;
  taglineEl.textContent = '';

  const renderBadges = (extra = {}) => {
    const wrap = $('#spotlight-badges');
    wrap.innerHTML = '';
    const items = [
      movie.rating === '—' ? 'TMDB · New' : `TMDB ★ ${movie.rating}`,
      String(movie.year),
      ...(extra.genres && extra.genres.length ? extra.genres : movie.genres || [movie.genre]),
      extra.runtime || '',
    ].filter(Boolean);
    items.forEach((txt) => {
      const b = document.createElement('span');
      b.className = 'spotlight-badge';
      b.textContent = txt;
      wrap.appendChild(b);
    });
  };
  renderBadges();

  const renderSpecs = (extra = {}) => {
    const specsWrap = $('#spotlight-specs');
    if (!specsWrap) return;
    specsWrap.innerHTML = '';

    const categories = extra.genres && extra.genres.length ? extra.genres : movie.genres || [movie.genre];
    const rows = [
      [movie.mediaType === 'tv' ? 'Creator' : 'Director', extra.director || 'Updating…'],
      ['Category', categories.join(', ')],
      ['Cast', Array.isArray(extra.cast) && extra.cast.length ? extra.cast.join(', ') : 'Updating…'],
      ['Language', movie.language],
      ['Release', extra.releaseDate || String(movie.year)],
      [movie.mediaType === 'tv' ? 'Seasons' : 'Runtime', extra.runtime || '—'],
    ];
    if (extra.writers) rows.push(['Writer', extra.writers]);
    if (extra.status) rows.push(['Status', extra.status]);

    rows.forEach(([label, val]) => {
      const box = document.createElement('div');
      box.className = label === 'Cast' || label === 'Category' ? 'spec-item spec-wide' : 'spec-item';
      const l = document.createElement('span');
      l.className = 'spec-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'spec-value';
      v.textContent = val;
      box.append(l, v);
      specsWrap.appendChild(box);
    });
  };

  $('#spotlight-overview').textContent = movie.tmdbId ? 'Loading full storyline & details…' : 'Curated regional highlight.';
  renderSpecs(
    movie.tmdbId
      ? {}
      : { director: '—', cast: ['Regional release'], runtime: '—', releaseDate: String(movie.year) }
  );
  renderOttPills($('#spotlight-ott'), movie.ott, movie.ottProviders, movie.title);

  const favBtn = $('#spotlight-fav');
  const syncFavBtn = () => {
    const saved = favourites.includes(movie.id);
    favBtn.textContent = saved ? '✓ In favourites' : '+ Add to favourites';
  };
  syncFavBtn();
  favBtn.onclick = () => {
    toggleFavourite(movie.id);
    syncFavBtn();
  };

  $('#spotlight-trailer').onclick = () => openTrailer(movie, $('#spotlight-trailer'));
  const imdbEl = $('#spotlight-imdb');
  imdbEl.href = safeHttpUrl(movie.imdb) || '#';

  section.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (!movie.tmdbId) return;
  if (spotlightAbort) spotlightAbort.abort();
  spotlightAbort = new AbortController();

  try {
    const res = await fetch(
      `/api/details?id=${encodeURIComponent(String(movie.tmdbId))}&type=${encodeURIComponent(movie.mediaType || 'movie')}`,
      { signal: spotlightAbort.signal }
    );
    if (!res.ok) throw new Error();
    const d = await res.json();

    if (d.backdrop) {
      $('#spotlight-backdrop').style.backgroundImage = `url('${safeHttpUrl(d.backdrop)}')`;
    }
    if (d.tagline) {
      taglineEl.textContent = `“${d.tagline}”`;
      taglineEl.hidden = false;
    }
    $('#spotlight-overview').textContent = d.overview || 'No storyline summary available yet.';
    renderBadges({ genres: d.genres, runtime: d.runtime });
    renderSpecs({
      director: d.director || 'Not listed',
      genres: d.genres,
      cast: d.cast && d.cast.length ? d.cast : ['Not listed'],
      releaseDate: d.releaseDate || String(movie.year),
      runtime: d.runtime || '—',
      writers: d.writers,
      status: d.status,
    });

    if (d.ott || (d.ottProviders && d.ottProviders.length)) {
      renderOttPills($('#spotlight-ott'), d.ott, d.ottProviders, movie.title);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    $('#spotlight-overview').textContent = `${movie.year} · ${movie.genre} · ${movie.language}`;
    renderSpecs({ director: 'Not available', cast: ['Not available'], runtime: '—' });
  }
}

$('#spotlight-close')?.addEventListener('click', () => {
  const section = $('#movie-spotlight');
  if (section) section.hidden = true;
});

// Hero rotating movie showcase
let heroSlides = [];
let heroIndex = 0;
let heroTimer = null;

function buildHeroSlides() {
  const featured = [...movies, ...fallbackMovies]
    .filter((m) => m && m.poster && !m.poster.startsWith('data:image/svg+xml'))
    .slice(0, 6);

  return featured.map((m) => ({
    title: m.title,
    meta: `${m.language.toUpperCase()} · ${m.genre.toUpperCase()} · ${m.year}`,
    rating: m.rating === '—' ? 'NEW' : m.rating,
    poster: safeHttpUrl(m.poster),
    movie: m,
  }));
}

function renderHeroSlide(idx) {
  const front = $('#hero-front-card');
  const img = $('#hero-poster-img');
  const titleEl = $('#hero-poster-title');
  const metaEl = $('#hero-poster-meta');
  const chip = $('#hero-rating-chip');
  const dotsWrap = $('#hero-dots');
  if (!front || !img || !titleEl || !metaEl || !heroSlides.length) return;

  heroIndex = ((idx % heroSlides.length) + heroSlides.length) % heroSlides.length;
  const slide = heroSlides[heroIndex];

  front.classList.add('switching');
  setTimeout(() => {
    img.src = slide.poster;
    img.onerror = () => {
      img.onerror = null;
      img.src = 'hero-poster.jpg';
    };

    titleEl.innerHTML = '';
    const words = String(slide.title).split(/\s+/);
    if (words.length > 1) {
      const last = words.pop();
      titleEl.append(document.createTextNode(words.join(' ') + ' '));
      titleEl.appendChild(document.createElement('br'));
      const b = document.createElement('b');
      b.textContent = last;
      titleEl.appendChild(b);
    } else {
      const b = document.createElement('b');
      b.textContent = slide.title;
      titleEl.appendChild(b);
    }

    metaEl.textContent = slide.meta;
    if (chip) {
      chip.innerHTML = '';
      chip.append(document.createTextNode(`✦ ${slide.rating} `));
      const span = document.createElement('span');
      span.textContent = slide.movie ? 'click to watch trailer' : 'featured now';
      chip.appendChild(span);
    }

    front.onclick = () => {
      if (slide.movie) openTrailer(slide.movie, front);
      else $('#catalog')?.scrollIntoView({ behavior: 'smooth' });
    };

    if (dotsWrap) {
      dotsWrap.querySelectorAll('button').forEach((b, i) => {
        b.classList.toggle('active', i === heroIndex);
      });
    }

    front.classList.remove('switching');
  }, 180);
}

function startHeroRotation() {
  clearInterval(heroTimer);
  if (heroSlides.length <= 1) return;
  heroTimer = setInterval(() => {
    renderHeroSlide(heroIndex + 1);
  }, 2000);
}

function refreshHeroSlides() {
  heroSlides = buildHeroSlides();
  const dotsWrap = $('#hero-dots');
  if (dotsWrap) {
    dotsWrap.innerHTML = '';
    heroSlides.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = i === 0 ? 'active' : '';
      b.setAttribute('aria-label', `Show ${s.title}`);
      b.onclick = (e) => {
        e.stopPropagation();
        renderHeroSlide(i);
        startHeroRotation();
      };
      dotsWrap.appendChild(b);
    });
  }
  if (heroSlides.length) renderHeroSlide(0);
  startHeroRotation();
}

$('#hero-art')?.addEventListener('mouseenter', () => clearInterval(heroTimer));
$('#hero-art')?.addEventListener('mouseleave', startHeroRotation);

async function loadDubbedMovies() {
  try {
    const res = await fetch('/api/movies?language=dubbed');
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.movies) && data.movies.length) {
      dubbedPool = data.movies;
      cacheMovies(dubbedPool);
      renderShelves();
    }
  } catch {
    // Keep fallback if offline
  }
}

renderShelves();
renderLibrary();
refreshHeroSlides();

// Authentication & Session Gate
let currentUser = null;
let authMode = 'login';

function userStorageKey(base) {
  return currentUser?.email ? `${base}:${currentUser.email}` : base;
}

function loadUserLibrary() {
  favourites = readStorage(userStorageKey('cinema-favourites'), []);
  recent = readStorage(userStorageKey('cinema-recent'), []);
  if (!Array.isArray(favourites)) favourites = [];
  if (!Array.isArray(recent)) recent = [];
  const cached = readStorage(userStorageKey('cinema-movie-cache'), []);
  if (Array.isArray(cached)) cacheMovies(cached);
  renderLibrary();
  renderShelves();
}

function updateProfileUi() {
  const btn = $('#profile-btn');
  const label = $('#profile-user-label');
  const loginBtn = $('#menu-login');
  const logoutBtn = $('#menu-logout');
  if (currentUser) {
    if (btn) btn.textContent = (currentUser.name || currentUser.email || 'U')[0].toUpperCase();
    if (label) label.textContent = `${currentUser.name} · ${currentUser.email}`;
    if (loginBtn) loginBtn.hidden = true;
    if (logoutBtn) logoutBtn.hidden = false;
  } else {
    if (btn) btn.textContent = 'S';
    if (label) label.textContent = 'Guest mode';
    if (loginBtn) loginBtn.hidden = false;
    if (logoutBtn) logoutBtn.hidden = true;
  }
}

function showAuthModal(open) {
  const modal = $('#auth-modal');
  if (!modal) return;
  modal.hidden = !open;
  modal.setAttribute('aria-hidden', String(!open));
  if (open) $('#auth-email')?.focus();
}

$('#auth-tabs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  authMode = btn.dataset.mode || 'login';
  document.querySelectorAll('#auth-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
  const isReg = authMode === 'register';
  $('#auth-name-wrap').hidden = !isReg;
  $('#auth-heading').textContent = isReg ? 'Create your account' : 'Welcome back';
  $('#auth-sub').textContent = isReg
    ? 'Sign up to save favourites and get personalized movie & web series picks.'
    : 'Sign in to access movies, web series, and your personal watchlist.';
  $('#auth-submit').innerHTML = isReg ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
  $('#auth-password').autocomplete = isReg ? 'new-password' : 'current-password';
  $('#auth-error').hidden = true;
});

$('#auth-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#auth-error');
  const submitBtn = $('#auth-submit');
  errEl.hidden = true;
  submitBtn.disabled = true;

  const payload = {
    email: $('#auth-email').value.trim(),
    password: $('#auth-password').value,
  };
  if (authMode === 'register') {
    payload.name = $('#auth-name').value.trim();
  }

  try {
    const res = await fetch(`/api/auth/${authMode === 'register' ? 'register' : 'login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Authentication failed');

    currentUser = data.user;
    updateProfileUi();
    loadUserLibrary();
    showAuthModal(false);
    loadLatestMovies();
    loadDubbedMovies();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  } finally {
    submitBtn.disabled = false;
  }
});

$('#menu-login')?.addEventListener('click', () => {
  setProfileMenu(false);
  showAuthModal(true);
});

function hideAccountPrompt() {
  const p = $('#account-prompt');
  if (p) p.hidden = true;
}

$('#prompt-dismiss')?.addEventListener('click', hideAccountPrompt);
$('#prompt-login')?.addEventListener('click', () => {
  hideAccountPrompt();
  showAuthModal(true);
});

profileBtn?.addEventListener('click', hideAccountPrompt);

$('#auth-close')?.addEventListener('click', () => showAuthModal(false));
$('#auth-backdrop')?.addEventListener('click', () => showAuthModal(false));
$('#auth-guest')?.addEventListener('click', () => showAuthModal(false));

$('#menu-logout')?.addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  currentUser = null;
  setProfileMenu(false);
  updateProfileUi();
  loadUserLibrary();
});

async function initAuth() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
    }
  } catch {
    // Guest mode fallback
  }
  updateProfileUi();
  loadUserLibrary();
  showAuthModal(false);

  if (!currentUser && !localStorage.getItem('cinema-login-prompted')) {
    localStorage.setItem('cinema-login-prompted', '1');
    const prompt = $('#account-prompt');
    if (prompt) prompt.hidden = false;
  }

  loadLatestMovies();
  loadDubbedMovies();
}

initAuth();
