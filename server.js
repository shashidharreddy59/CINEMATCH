const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { URL } = require('url');

const root = __dirname;

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const env = loadEnv(path.join(root, '.env'));
const key = process.env.TMDB_API_KEY || env.TMDB_API_KEY || '';
const port = Number(process.env.PORT || env.PORT || 3000);

const dataDir = process.env.VERCEL ? os.tmpdir() : root;
const USERS_FILE = path.join(dataDir, 'users.json');
const SECRET_FILE = path.join(dataDir, '.session-secret');

function getSessionSecret() {
  if (process.env.SESSION_SECRET || env.SESSION_SECRET) {
    return process.env.SESSION_SECRET || env.SESSION_SECRET;
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, 'utf8');
  return secret;
}
const SESSION_SECRET = getSessionSecret();

function readUsers() {
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!data || !data.email || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  return verifyToken(cookies.cm_session);
}

const authAttempts = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const entry = authAttempts.get(ip) || { count: 0, resetAt: now + 5 * 60 * 1000 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 5 * 60 * 1000;
  }
  entry.count += 1;
  authAttempts.set(ip, entry);
  return entry.count > 20;
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const genres = {
  28: 'Action',
  10759: 'Action',
  35: 'Comedy',
  10751: 'Comedy',
  18: 'Drama',
  10768: 'Drama',
  27: 'Horror',
  10749: 'Romance',
  878: 'Sci-fi',
  10765: 'Sci-fi',
  53: 'Thriller',
  80: 'Thriller',
  9648: 'Thriller',
  16: 'Animation',
  99: 'Documentary',
};

const genreNameToId = {
  action: '28',
  comedy: '35',
  drama: '18',
  horror: '27',
  romance: '10749',
  'sci-fi': '878',
  thriller: '53',
  animation: '16',
  documentary: '99',
};

const languages = {
  te: 'Telugu',
  hi: 'Hindi',
  ta: 'Tamil',
  ml: 'Malayalam',
  kn: 'Kannada',
  en: 'English',
};

const STATIC_FILES = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'application/javascript; charset=utf-8' }],
  ['/hero-poster.jpg', { file: 'hero-poster.jpg', type: 'image/jpeg' }],
]);

const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCached(cacheKey) {
  const entry = cache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(cacheKey);
    return null;
  }
  return entry.value;
}

function setCached(cacheKey, value, ttlMs = CACHE_TTL_MS) {
  if (cache.size > 800) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(cacheKey, { value, expiresAt: Date.now() + ttlMs });
}

function send(res, status, data, type = 'application/json; charset=utf-8', cacheControl = 'no-store', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...extraHeaders,
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

async function tmdb(endpoint, params = {}) {
  const url = new URL(`https://api.themoviedb.org/3${endpoint}`);
  const cleanParams = { api_key: key };
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') cleanParams[k] = String(v);
  }
  url.search = new URLSearchParams(cleanParams);

  const cacheKey = `${endpoint}?${url.searchParams.toString()}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  const r = await fetch(url);
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  const json = await r.json();
  setCached(cacheKey, json);
  return json;
}

function formatOtt(providers) {
  const india = providers?.results?.IN;
  const names = (india?.flatrate || []).map((x) => x.provider_name).filter(Boolean);
  return names.length ? names.join(' · ') : 'Available soon';
}

function formatOttProviders(providers) {
  const india = providers?.results?.IN;
  return (india?.flatrate || [])
    .filter((x) => x && x.provider_name)
    .slice(0, 4)
    .map((x) => ({
      name: x.provider_name,
      logo: x.logo_path ? `https://image.tmdb.org/t/p/w92${x.logo_path}` : '',
    }));
}

function eraDateRange(era) {
  const today = new Date().toISOString().slice(0, 10);
  if (era === 'Classic') return { gte: '1950-01-01', lte: '1999-12-31' };
  if (era === 'Modern') return { gte: '2000-01-01', lte: '2015-12-31' };
  if (era === 'Current') return { gte: '2016-01-01', lte: today };
  return { gte: '2020-01-01', lte: today };
}

async function getProvidersFast(id, mediaType = 'movie', timeoutMs = 1200) {
  try {
    const endpoint = mediaType === 'tv' ? `/tv/${id}/watch/providers` : `/movie/${id}/watch/providers`;
    const p = tmdb(endpoint);
    const t = new Promise((resolve) => setTimeout(() => resolve({}), timeoutMs));
    return await Promise.race([p, t]);
  } catch {
    return {};
  }
}

function mapMedia(m, providers = {}, forcedType = null) {
  const mediaType = forcedType || (m.media_type === 'tv' || m.first_air_date ? 'tv' : 'movie');
  const lang = languages[m.original_language] || m.original_language?.toUpperCase() || 'International';
  const title = m.title || m.name || m.original_title || m.original_name || 'Untitled';
  const dateStr = m.release_date || m.first_air_date || '';
  const matchedGenres = (m.genre_ids || []).map((id) => genres[id]).filter(Boolean);
  const imagePath = m.poster_path || m.backdrop_path || '';

  return {
    id: `${mediaType === 'tv' ? 'tv' : 'tmdb'}-${m.id}`,
    tmdbId: m.id,
    mediaType,
    title,
    year: Number(dateStr.slice(0, 4)) || 2026,
    language: lang,
    genre: matchedGenres[0] || 'Drama',
    genres: matchedGenres.length ? matchedGenres : ['Drama'],
    rating: m.vote_average ? m.vote_average.toFixed(1) : '—',
    popularity: m.popularity || 0,
    color: mediaType === 'tv' ? '#33285c' : '#284b80',
    poster: imagePath ? `https://image.tmdb.org/t/p/w500${imagePath}` : '',
    imdb: `https://www.imdb.com/find/?q=${encodeURIComponent(title)}&s=${mediaType === 'tv' ? 'tt' : 'tt'}`,
    ott: formatOtt(providers),
    ottProviders: formatOttProviders(providers),
  };
}

function phoneticVariants(query) {
  const clean = query.trim();
  const variants = new Set([clean]);

  // Common Indian transliteration expansions/collapses
  const collapsed = clean
    .replace(/aa+/gi, 'a')
    .replace(/ee+/gi, 'i')
    .replace(/oo+/gi, 'u')
    .replace(/([kgtdpb])h/gi, '$1');
  if (collapsed.length >= 2) variants.add(collapsed);

  // Common single-to-double vowel expansions for well-known Indian patterns
  const expanded = clean
    .replace(/bahu/gi, 'baahu')
    .replace(/salar/gi, 'salaar')
    .replace(/sita\s*ramam/gi, 'sita ramam')
    .replace(/hi\s*nanna/gi, 'hi nanna')
    .replace(/kgf/gi, 'k.g.f');
  variants.add(expanded);

  return [...variants].slice(0, 3);
}

const OTT_PROVIDERS = {
  netflix: '8',
  prime: '119',
  hotstar: '122|2336',
  aha: '532',
  zee5: '232',
  sonyliv: '237',
};

async function apiMovies(url, res) {
  if (!key || key === 'replace_with_your_rotated_tmdb_key') {
    return send(res, 503, { error: 'TMDB_API_KEY is not configured in .env' });
  }

  const query = (url.searchParams.get('query') || '').trim().slice(0, 100);
  const language = url.searchParams.get('language') || 'all';
  const ottParam = url.searchParams.get('ott') || 'all';
  const ottProviderId = OTT_PROVIDERS[ottParam] || '';
  const genreParam = (url.searchParams.get('genre') || 'all').trim().toLowerCase();
  const genreFilterId = genreParam !== 'all' ? genreNameToId[genreParam] || '' : '';
  const mediaTypeParam = url.searchParams.get('type') || 'all';
  const mediaTypeFilter = ['all', 'movie', 'tv'].includes(mediaTypeParam) ? mediaTypeParam : 'all';
  const era = url.searchParams.get('era') || '';
  const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 && rawPage <= 250 ? rawPage : 1;

  const allowedLang = new Set(['all', 'te', 'hi', 'ta', 'ml', 'kn', 'en', 'dubbed']);
  const langFilter = allowedLang.has(language) ? language : 'all';

  let rawResults = [];
  let totalPages = 1;
  let totalResults = 0;

  if (query) {
    const qLower = query.toLowerCase();
    const matchedGenreId =
      genreNameToId[qLower] || Object.entries(genreNameToId).find(([name]) => qLower.includes(name))?.[1];

    const variants = phoneticVariants(query);
    const searchCalls = [
      mediaTypeFilter !== 'tv'
        ? tmdb('/search/movie', { query: variants[0], page, include_adult: 'false' }).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
      mediaTypeFilter !== 'tv' && page === 1
        ? tmdb('/search/movie', { query: variants[0], page: 2, include_adult: 'false' }).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
      mediaTypeFilter !== 'movie'
        ? tmdb('/search/tv', { query: variants[0], page, include_adult: 'false' }).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
      ...variants.slice(1).map((v) =>
        tmdb('/search/movie', { query: v, page: 1, include_adult: 'false' }).catch(() => ({ results: [] }))
      ),
      page === 1
        ? tmdb('/search/person', { query, page: 1, include_adult: 'false' }).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
      matchedGenreId
        ? tmdb('/discover/movie', {
            sort_by: 'popularity.desc',
            with_genres: matchedGenreId,
            with_original_language: langFilter === 'all' || langFilter === 'dubbed' ? '' : langFilter,
            page,
          }).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
    ];

    const allResponses = await Promise.all(searchCalls);
    const movieA = (allResponses[0].results || []).map((m) => ({ ...m, media_type: 'movie' }));
    const movieB = (allResponses[1].results || []).map((m) => ({ ...m, media_type: 'movie' }));
    const tvA = (allResponses[2].results || []).map((s) => ({ ...s, media_type: 'tv' }));
    const variantMovies = allResponses
      .slice(3, 3 + (variants.length - 1))
      .flatMap((r) => (r.results || []).map((m) => ({ ...m, media_type: 'movie' })));
    const personData = allResponses[3 + (variants.length - 1)];
    const genreData = (allResponses[4 + (variants.length - 1)].results || []).map((m) => ({
      ...m,
      media_type: 'movie',
    }));

    const personItems = [];
    for (const person of (personData.results || []).slice(0, 4)) {
      for (const item of person.known_for || []) {
        if (item && (item.media_type === 'movie' || item.media_type === 'tv')) {
          if (mediaTypeFilter === 'all' || item.media_type === mediaTypeFilter) {
            personItems.push(item);
          }
        }
      }
    }

    const combinedSearch = [
      ...movieA,
      ...tvA,
      ...movieB,
      ...variantMovies,
      ...personItems,
      ...genreData,
    ];

    const seenIds = new Set();
    rawResults = combinedSearch.filter((m) => {
      if (!m || !m.id) return false;
      const keyId = `${m.media_type || 'movie'}-${m.id}`;
      if (seenIds.has(keyId)) return false;
      seenIds.add(keyId);
      return true;
    });

    totalPages = Math.min(Math.max(1, allResponses[0].total_pages || 1, allResponses[2].total_pages || 1), 250);
    totalResults = Math.max((allResponses[0].total_results || 0) + (allResponses[2].total_results || 0), rawResults.length);

    const langRank = (lang) => {
      if (langFilter !== 'all' && langFilter !== 'dubbed' && lang === langFilter) return 120;
      if (lang === 'te') return 80;
      if (lang === 'hi' || lang === 'ta' || lang === 'ml' || lang === 'kn') return 30;
      return 0;
    };

    const qTokens = qLower.split(/\s+/).filter(Boolean);
    const titleScore = (m) => {
      const t = (m.title || m.name || m.original_title || m.original_name || '').toLowerCase();
      let s = 0;
      if (t === qLower) s += 1000;
      else if (t.startsWith(qLower)) s += 500;
      else if (t.includes(qLower)) s += 250;
      else if (qTokens.length && qTokens.every((tok) => t.includes(tok))) s += 120;

      s += langRank(m.original_language);
      if (m.poster_path || m.backdrop_path) s += 20;
      s += Math.min(m.popularity || 0, 100);
      return s;
    };

    rawResults.sort((a, b) => titleScore(b) - titleScore(a));

    rawResults = rawResults.slice(0, 36);

    const mapped = await Promise.all(
      rawResults.map(async (m, idx) => {
        const type = m.media_type || 'movie';
        const providers = idx < 10 ? await getProvidersFast(m.id, type, 900) : {};
        return mapMedia(m, providers, type);
      })
    );

    return send(
      res,
      200,
      { movies: mapped, page, totalPages, total: totalResults },
      'application/json; charset=utf-8',
      'public, max-age=300'
    );
  }

  // Catalog browse (movies + web series)
  const range = eraDateRange(era);
  const tmdbPageA = (page - 1) * 2 + 1;
  const tmdbPageB = tmdbPageA + 1;

  const baseMovieParams = {
    sort_by: 'popularity.desc',
    'primary_release_date.lte': range.lte,
    'primary_release_date.gte': range.gte,
    with_original_language: langFilter === 'all' || langFilter === 'dubbed' ? '' : langFilter,
    with_genres: genreFilterId,
    'vote_count.gte': era === 'Classic' || era === 'Modern' ? '20' : '1',
    watch_region: ottProviderId ? 'IN' : '',
    with_watch_providers: ottProviderId,
    with_watch_monetization_types: ottProviderId ? 'flatrate' : '',
  };

  const baseTvParams = {
    sort_by: 'popularity.desc',
    'first_air_date.lte': range.lte,
    'first_air_date.gte': range.gte,
    with_original_language: langFilter === 'all' || langFilter === 'dubbed' ? '' : langFilter,
    with_genres: genreFilterId,
    'vote_count.gte': '1',
    watch_region: ottProviderId ? 'IN' : '',
    with_watch_providers: ottProviderId,
    with_watch_monetization_types: ottProviderId ? 'flatrate' : '',
  };

  const tag = (resObj, type) => (resObj?.results || []).map((item) => ({ ...item, media_type: type }));

  let responses = [];
  if (mediaTypeFilter === 'tv') {
    const tvCalls =
      langFilter === 'dubbed'
        ? [
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'hi', page }),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'ta', page }).catch(() => ({ results: [] })),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'ml', page }).catch(() => ({ results: [] })),
          ]
        : langFilter === 'all'
        ? [
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'te', page }),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'hi', page }).catch(() => ({ results: [] })),
            tmdb('/discover/tv', { ...baseTvParams, page }).catch(() => ({ results: [] })),
          ]
        : [
            tmdb('/discover/tv', { ...baseTvParams, page: tmdbPageA }),
            tmdb('/discover/tv', { ...baseTvParams, page: tmdbPageB }).catch(() => ({ results: [] })),
          ];
    const resList = await Promise.all(tvCalls);
    responses = resList.map((r) => ({ ...r, results: tag(r, 'tv') }));
  } else if (mediaTypeFilter === 'movie') {
    const movieCalls =
      langFilter === 'dubbed'
        ? [
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'hi', page }),
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'ta', page }).catch(() => ({ results: [] })),
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'ml', page }).catch(() => ({ results: [] })),
          ]
        : langFilter === 'all'
        ? [
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'te', page }),
            tmdb('/discover/movie', { ...baseMovieParams, page: tmdbPageA }).catch(() => ({ results: [] })),
          ]
        : [
            tmdb('/discover/movie', { ...baseMovieParams, page: tmdbPageA }),
            tmdb('/discover/movie', { ...baseMovieParams, page: tmdbPageB }).catch(() => ({ results: [] })),
          ];
    const resList = await Promise.all(movieCalls);
    responses = resList.map((r) => ({ ...r, results: tag(r, 'movie') }));
  } else {
    // Both Movies + Web Series (Telugu first)
    const calls =
      langFilter === 'dubbed'
        ? [
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'hi', page }),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'hi', page }).catch(() => ({ results: [] })),
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'ta', page }).catch(() => ({ results: [] })),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'ta', page }).catch(() => ({ results: [] })),
          ]
        : langFilter === 'all'
        ? [
            tmdb('/discover/movie', { ...baseMovieParams, with_original_language: 'te', page }),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'te', page }).catch(() => ({ results: [] })),
            tmdb('/discover/movie', { ...baseMovieParams, page: tmdbPageA }).catch(() => ({ results: [] })),
            tmdb('/discover/tv', { ...baseTvParams, with_original_language: 'hi', page }).catch(() => ({ results: [] })),
            tmdb('/discover/tv', { ...baseTvParams, page }).catch(() => ({ results: [] })),
          ]
        : [
            tmdb('/discover/movie', { ...baseMovieParams, page }),
            tmdb('/discover/tv', { ...baseTvParams, page }).catch(() => ({ results: [] })),
          ];

    const resList = await Promise.all(calls);
    responses = resList.map((r, idx) => {
      const isTv =
        (langFilter === 'dubbed' && (idx === 1 || idx === 3)) ||
        (langFilter === 'all' && (idx === 1 || idx === 3 || idx === 4)) ||
        (langFilter !== 'dubbed' && langFilter !== 'all' && idx === 1);
      return { ...r, results: tag(r, isTv ? 'tv' : 'movie') };
    });
  }

  const combined = responses.flatMap((r) => r.results || []);
  const seen = new Set();
  rawResults = combined.filter((m) => {
    if (!m) return false;
    const keyId = `${m.media_type}-${m.id}`;
    if (seen.has(keyId)) return false;
    seen.add(keyId);
    return Boolean(m.poster_path || m.backdrop_path);
  });

  totalPages = Math.min(Math.max(1, ...(responses.map((r) => r.total_pages || 1))), 250);
  totalResults = responses[0]?.total_results || rawResults.length;

  const mapped = await Promise.all(
    rawResults.slice(0, 44).map(async (m, idx) => {
      const type = m.media_type || 'movie';
      const providers = idx < 20 ? await getProvidersFast(m.id, type, 1200) : {};
      const item = mapMedia(m, providers, type);
      if (langFilter === 'dubbed' && item.language !== 'Telugu') {
        item.language = `${item.language} · Telugu dubbed`;
      }
      return item;
    })
  );

  return send(
    res,
    200,
    { movies: mapped, page, totalPages, total: totalResults },
    'application/json; charset=utf-8',
    'public, max-age=300'
  );
}

async function apiRecommend(url, res) {
  if (!key || key === 'replace_with_your_rotated_tmdb_key') {
    return send(res, 503, { error: 'TMDB_API_KEY is not configured in .env' });
  }

  const rawGenres = (url.searchParams.get('genres') || '')
    .split(',')
    .map((g) => genreNameToId[g.trim().toLowerCase()])
    .filter(Boolean);
  const era = url.searchParams.get('era') || 'Current';
  const pacing = url.searchParams.get('pacing') || 'Balanced';
  const language = url.searchParams.get('language') || 'all';
  const allowedLang = new Set(['all', 'te', 'hi', 'ta', 'ml', 'kn', 'en']);
  const langFilter = allowedLang.has(language) ? language : 'all';

  const range = eraDateRange(era);
  const topGenre = rawGenres[0] || '';
  const allGenresPipe = rawGenres.join('|');

  const base = {
    sort_by: 'vote_average.desc',
    'primary_release_date.gte': range.gte,
    'primary_release_date.lte': range.lte,
    'vote_count.gte': era === 'Current' ? '25' : '50',
    'vote_average.gte': '6.0',
  };

  if (pacing === 'Slow burn') base['with_runtime.gte'] = '120';
  if (pacing === 'Edge of seat') base['with_runtime.lte'] = '155';

  // Fetch Telugu matches for user's top genre + general matches across selected genres
  const calls = [];
  if (langFilter === 'all') {
    calls.push(
      tmdb('/discover/movie', {
        ...base,
        with_original_language: 'te',
        with_genres: allGenresPipe,
        'vote_count.gte': '5',
        page: 1,
      }).catch(() => ({ results: [] }))
    );
    calls.push(
      tmdb('/discover/movie', {
        ...base,
        with_genres: topGenre || allGenresPipe,
        page: 1,
      }).catch(() => ({ results: [] }))
    );
  } else {
    calls.push(
      tmdb('/discover/movie', {
        ...base,
        with_original_language: langFilter,
        with_genres: allGenresPipe,
        'vote_count.gte': langFilter === 'te' ? '5' : '15',
        page: 1,
      }).catch(() => ({ results: [] }))
    );
  }

  const responses = await Promise.all(calls);
  const seen = new Set();
  const rawResults = responses
    .flatMap((r) => r.results || [])
    .filter((m) => {
      if (!m || !m.id || seen.has(m.id)) return false;
      seen.add(m.id);
      return Boolean(m.poster_path || m.backdrop_path);
    })
    .slice(0, 16);

  const mapped = await Promise.all(
    rawResults.map(async (m, idx) => {
      const providers = idx < 6 ? await getProvidersFast(m.id, 'movie', 450) : {};
      return mapMedia(m, providers, 'movie');
    })
  );

  return send(
    res,
    200,
    { movies: mapped },
    'application/json; charset=utf-8',
    'public, max-age=300'
  );
}

async function apiTrailer(url, res) {
  if (!key || key === 'replace_with_your_rotated_tmdb_key') {
    return send(res, 503, { error: 'TMDB_API_KEY is not configured in .env' });
  }
  const id = url.searchParams.get('id') || '';
  const type = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  if (!/^\d+$/.test(id)) {
    return send(res, 400, { error: 'Valid numeric movie id is required' });
  }
  const data = await tmdb(`/${type}/${id}/videos`);
  const trailer =
    (data.results || []).find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
    (data.results || []).find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
    (data.results || []).find((v) => v.site === 'YouTube');

  return send(
    res,
    200,
    { key: trailer?.key || null },
    'application/json; charset=utf-8',
    'public, max-age=1800'
  );
}

async function apiDetails(url, res) {
  if (!key || key === 'replace_with_your_rotated_tmdb_key') {
    return send(res, 503, { error: 'TMDB_API_KEY is not configured in .env' });
  }
  const id = url.searchParams.get('id') || '';
  const type = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  if (!/^\d+$/.test(id)) {
    return send(res, 400, { error: 'Valid numeric id is required' });
  }

  const [details, providers] = await Promise.all([
    tmdb(`/${type}/${id}`, { append_to_response: 'credits' }),
    getProvidersFast(id, type, 1000),
  ]);

  const cast = (details.credits?.cast || [])
    .slice(0, 5)
    .map((c) => c.name)
    .filter(Boolean);

  const director =
    type === 'tv'
      ? (details.created_by || []).map((c) => c.name).filter(Boolean).slice(0, 2).join(', ')
      : (details.credits?.crew || [])
          .filter((c) => c.job === 'Director')
          .map((c) => c.name)
          .slice(0, 2)
          .join(', ');

  const runtime =
    type === 'tv'
      ? details.number_of_seasons
        ? `${details.number_of_seasons} Season${details.number_of_seasons > 1 ? 's' : ''}${
            details.number_of_episodes ? ` · ${details.number_of_episodes} Episodes` : ''
          }`
        : ''
      : details.runtime
      ? `${Math.floor(details.runtime / 60)}h ${details.runtime % 60}m`
      : '';

  const writers = (details.credits?.crew || [])
    .filter((c) => c.job === 'Screenplay' || c.job === 'Writer' || c.job === 'Story')
    .map((c) => c.name)
    .filter((name, idx, arr) => name && arr.indexOf(name) === idx)
    .slice(0, 2)
    .join(', ');

  return send(
    res,
    200,
    {
      overview: details.overview || '',
      tagline: details.tagline || '',
      runtime,
      cast,
      director,
      writers,
      releaseDate: details.release_date || details.first_air_date || '',
      status: details.status || '',
      genres: (details.genres || []).map((g) => g.name).filter(Boolean),
      backdrop: details.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : '',
      poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : '',
      ott: formatOtt(providers),
      ottProviders: formatOttProviders(providers),
    },
    'application/json; charset=utf-8',
    'public, max-age=1800'
  );
}

async function handleAuth(req, res, pathname) {
  const ip = req.socket?.remoteAddress || 'unknown';
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = getSessionUser(req);
    if (!user) return send(res, 401, { error: 'Not authenticated' });
    return send(res, 200, { user: { name: user.name, email: user.email } });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    return send(
      res,
      200,
      { ok: true },
      'application/json; charset=utf-8',
      'no-store',
      { 'Set-Cookie': 'cm_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }
    );
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (isRateLimited(ip)) {
    return send(res, 429, { error: 'Too many attempts. Please wait a few minutes.' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return send(res, 400, { error: e.message || 'Invalid request' });
  }

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return send(res, 400, { error: 'Please enter a valid email address.' });
  }

  if (pathname === '/api/auth/register') {
    const name = String(body.name || '').trim().slice(0, 40);
    if (name.length < 2) return send(res, 400, { error: 'Name must be at least 2 characters.' });
    if (password.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });

    const users = readUsers();
    if (users.some((u) => u.email === email)) {
      return send(res, 409, { error: 'An account with this email already exists.' });
    }

    const user = { name, email, passwordHash: hashPassword(password), createdAt: new Date().toISOString() };
    users.push(user);
    writeUsers(users);

    const token = signToken({ name: user.name, email: user.email, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    return send(
      res,
      201,
      { user: { name: user.name, email: user.email } },
      'application/json; charset=utf-8',
      'no-store',
      { 'Set-Cookie': `cm_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` }
    );
  }

  if (pathname === '/api/auth/login') {
    const users = readUsers();
    const user = users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return send(res, 401, { error: 'Invalid email or password.' });
    }

    const token = signToken({ name: user.name, email: user.email, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    return send(
      res,
      200,
      { user: { name: user.name, email: user.email } },
      'application/json; charset=utf-8',
      'no-store',
      { 'Set-Cookie': `cm_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` }
    );
  }

  return send(res, 404, { error: 'Not found' });
}

async function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
    return send(res, 405, { error: 'Method not allowed' });
  }

  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (url.pathname.startsWith('/api/auth/')) {
      return await handleAuth(req, res, url.pathname);
    }

    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/movies') return await apiMovies(url, res);
      if (url.pathname === '/api/recommend') return await apiRecommend(url, res);
      if (url.pathname === '/api/details') return await apiDetails(url, res);
      if (url.pathname === '/api/trailer') return await apiTrailer(url, res);
    }

    const staticEntry = STATIC_FILES.get(url.pathname);
    if (!staticEntry) {
      return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    }

    const fullPath = path.resolve(root, staticEntry.file);
    if (!fullPath.startsWith(root + path.sep) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    }

    const content = fs.readFileSync(fullPath);
    return send(res, 200, content, staticEntry.type, 'no-cache');
  } catch (err) {
    return send(res, 500, { error: 'Live movie service temporarily unavailable' });
  }
}

if (require.main === module) {
  http.createServer(handleRequest).listen(port, () => {
    console.log(`CineMatch is running at http://localhost:${port}`);
  });
}

module.exports = handleRequest;
