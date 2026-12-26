'use strict';

// Defensive error escape hatch so unexpected runtime errors never leave a dead screen.
(() => {
  const showError = () => {
    const banner = document.getElementById('errorBanner');
    if (banner) banner.hidden = false;
  };
  window.addEventListener('error', showError);
  window.addEventListener('unhandledrejection', showError);
})();

const el = id => document.getElementById(id);
const STORAGE_LANG_KEY = 'word-guess-daily.language';
const STORAGE_STATE_KEY = 'word-guess-daily.state.v1';
const SCHEMA_VERSION = 1;
const WORD_LEN = 5;
const MAX_ROWS = 6;
const MAX_STREAK_HISTORY = 30;
const PUBLIC_URL = 'https://peterkuo.github.io/word-guess-daily/';
const EPOCH_DATE = [2026, 0, 1]; // 2026-01-01 = Daily #001
const STARTER_SAMPLE = 'CRANE';

const KEY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK']
];

const RANK = { absent: 1, present: 2, correct: 3 };

// Deterministic PRNG & shuffle so every player worldwide gets the exact same daily word.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAILY_ORDER = (() => {
  const list = ANSWER_WORDS.slice();
  const rng = mulberry32(20260101);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
})();

const PRACTICE_ORDER = (() => {
  const list = ANSWER_WORDS.slice();
  const rng = mulberry32(20260999);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
})();

const PRACTICE_ID_BY_WORD = new Map(PRACTICE_ORDER.map((w, idx) => [w, idx + 1]));

function parsePracticeParam(raw) {
  if (!raw || !/^\d{1,5}$/.test(String(raw).trim())) return 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= PRACTICE_ORDER.length ? n : 0;
}

function getPracticeWordById(id) {
  return id >= 1 && id <= PRACTICE_ORDER.length ? PRACTICE_ORDER[id - 1] : '';
}

function getPracticeIdForWord(word) {
  return PRACTICE_ID_BY_WORD.get(word) || 1;
}

function getTodayInfo(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const epochUtc = Date.UTC(EPOCH_DATE[0], EPOCH_DATE[1], EPOCH_DATE[2]);
  const todayUtc = Date.UTC(y, m, d);
  const diffDays = Math.floor((todayUtc - epochUtc) / 86400000);
  const dayNumber = Math.max(1, diffDays + 1);
  const wordIndex = ((diffDays % DAILY_ORDER.length) + DAILY_ORDER.length) % DAILY_ORDER.length;
  return { key, dayNumber, answer: DAILY_ORDER[wordIndex] };
}

// Standard two-pass Wordle evaluation handling duplicate letters accurately.
function evaluateGuess(guess, answer) {
  const result = Array(WORD_LEN).fill('absent');
  const counts = Object.create(null);
  for (let i = 0; i < WORD_LEN; i++) {
    const ch = answer[i];
    if (guess[i] === ch) result[i] = 'correct';
    else counts[ch] = (counts[ch] || 0) + 1;
  }
  for (let i = 0; i < WORD_LEN; i++) {
    if (result[i] === 'correct') continue;
    const ch = guess[i];
    if (counts[ch] > 0) {
      result[i] = 'present';
      counts[ch]--;
    }
  }
  return result;
}

function emptyStats() {
  return {
    played: 0,
    wins: 0,
    streak: 0,
    maxStreak: 0,
    dist: [0, 0, 0, 0, 0, 0],
    streakHistory: [],
    lastDailyCompleted: ''
  };
}

function newBoard(answer, dayKey = '', dayNumber = 0, puzzleId = 0) {
  return {
    answer,
    dayKey,
    dayNumber,
    puzzleId,
    guesses: [],
    current: '',
    status: 'playing' // 'playing' | 'won' | 'lost'
  };
}

function pickPracticeWord(recent = []) {
  const skip = new Set(recent.slice(-100));
  const pool = ANSWER_WORDS.filter(w => !skip.has(w));
  const wordPool = pool.length ? pool : ANSWER_WORDS;
  return wordPool[Math.floor(Math.random() * wordPool.length)];
}

function defaultState() {
  const today = getTodayInfo();
  const practiceAnswer = pickPracticeWord([]);
  return {
    schemaVersion: SCHEMA_VERSION,
    prefs: {
      contrast: false,
      hard: false,
      strict: true
    },
    daily: newBoard(today.answer, today.key, today.dayNumber, 0),
    practice: newBoard(practiceAnswer, '', 0, getPracticeIdForWord(practiceAnswer)),
    recentPractice: [practiceAnswer],
    stats: {
      daily: emptyStats(),
      practice: emptyStats()
    }
  };
}

function sanitizeBoard(raw, fallback, isPractice = false) {
  if (!raw || typeof raw !== 'object') return fallback;
  const answer = typeof raw.answer === 'string' && /^[A-Z]{5}$/.test(raw.answer) ? raw.answer : fallback.answer;
  const guesses = Array.isArray(raw.guesses)
    ? raw.guesses.filter(g => typeof g === 'string' && /^[A-Z]{5}$/.test(g)).slice(0, MAX_ROWS)
    : [];
  const current = typeof raw.current === 'string' ? raw.current.toUpperCase().replace(/[^A-Z]/g, '').slice(0, WORD_LEN) : '';
  const status = ['playing', 'won', 'lost'].includes(raw.status) ? raw.status : 'playing';
  const puzzleId = isPractice
    ? (Number.isInteger(raw.puzzleId) && raw.puzzleId >= 1 && raw.puzzleId <= PRACTICE_ORDER.length ? raw.puzzleId : getPracticeIdForWord(answer))
    : 0;
  return {
    answer,
    dayKey: typeof raw.dayKey === 'string' ? raw.dayKey : fallback.dayKey,
    dayNumber: Number.isInteger(raw.dayNumber) ? raw.dayNumber : fallback.dayNumber,
    puzzleId,
    guesses,
    current,
    status
  };
}

function sanitizeStats(raw) {
  const base = emptyStats();
  if (!raw || typeof raw !== 'object') return base;
  base.played = Number.isInteger(raw.played) && raw.played >= 0 ? raw.played : 0;
  base.wins = Number.isInteger(raw.wins) && raw.wins >= 0 ? raw.wins : 0;
  base.streak = Number.isInteger(raw.streak) && raw.streak >= 0 ? raw.streak : 0;
  base.maxStreak = Number.isInteger(raw.maxStreak) && raw.maxStreak >= 0 ? raw.maxStreak : 0;
  if (Array.isArray(raw.dist) && raw.dist.length === MAX_ROWS) {
    base.dist = raw.dist.map(n => (Number.isInteger(n) && n >= 0 ? n : 0));
  }
  if (Array.isArray(raw.streakHistory)) {
    base.streakHistory = raw.streakHistory
      .filter(n => Number.isInteger(n) && n >= 0)
      .slice(-MAX_STREAK_HISTORY);
  }
  base.lastDailyCompleted = typeof raw.lastDailyCompleted === 'string' ? raw.lastDailyCompleted : '';
  return base;
}

function loadState() {
  const fallback = defaultState();
  try {
    const rawText = localStorage.getItem(STORAGE_STATE_KEY);
    if (!rawText) return fallback;
    const raw = JSON.parse(rawText);
    if (!raw || typeof raw !== 'object' || raw.schemaVersion !== SCHEMA_VERSION) return fallback;
    const merged = {
      schemaVersion: SCHEMA_VERSION,
      prefs: {
        contrast: Boolean(raw.prefs?.contrast),
        hard: Boolean(raw.prefs?.hard),
        strict: raw.prefs?.strict !== false
      },
      daily: sanitizeBoard(raw.daily, fallback.daily, false),
      practice: sanitizeBoard(raw.practice, fallback.practice, true),
      recentPractice: Array.isArray(raw.recentPractice)
        ? raw.recentPractice.filter(w => typeof w === 'string' && /^[A-Z]{5}$/.test(w)).slice(-100)
        : fallback.recentPractice,
      stats: {
        daily: sanitizeStats(raw.stats?.daily),
        practice: sanitizeStats(raw.stats?.practice)
      }
    };
    const today = getTodayInfo();
    if (merged.daily.dayKey !== today.key) {
      merged.daily = newBoard(today.answer, today.key, today.dayNumber);
    }
    return merged;
  } catch {
    return fallback;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
  } catch {}
}

// Language setup following languages.md strict primary-language priority.
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(STORAGE_LANG_KEY)); } catch {}
const activeLang = () => choice || detectLanguage(navigator.languages, navigator.language);
const t = key => (messages[activeLang()] || messages.en)[key] || messages.en[key] || key;

function renderRichText(node, text) {
  node.textContent = '';
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      node.append(strong);
    } else if (part) {
      node.append(document.createTextNode(part));
    }
  }
}

let state = loadState();
let mode = 'daily';
let statsTab = 'daily';
let animating = false;
let toastTimer = null;
let prefsStatusTimer = null;
let countdownTimer = null;
let giveUpConfirmTimer = null;
let resetConfirmTimer = null;
let initialChallengeId = 0;

// Support direct serverless practice challenge links (?p=0482).
(() => {
  const pid = parsePracticeParam(new URLSearchParams(location.search).get('p'));
  if (!pid) return;
  const word = getPracticeWordById(pid);
  if (!word) return;
  mode = 'practice';
  initialChallengeId = pid;
  if (state.practice.puzzleId !== pid || state.practice.answer !== word) {
    state.practice = newBoard(word, '', 0, pid);
    saveState();
  }
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('p');
    history.replaceState(null, '', url);
  }
})();

// Build DOM refs
const language = el('language');
const helpDialog = el('helpDialog');
const statsDialog = el('statsDialog');
const boardEl = el('board');
const keyboardEl = el('keyboard');

el('version').textContent = RELEASE + ' · Beta';
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

// Build 6x5 tiles once to keep DOM stable with zero flicker.
const tileNodes = [];
const rowNodes = [];
for (let r = 0; r < MAX_ROWS; r++) {
  const row = document.createElement('div');
  row.className = 'board-row';
  row.setAttribute('role', 'row');
  const rowTiles = [];
  for (let c = 0; c < WORD_LEN; c++) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.setAttribute('role', 'gridcell');
    row.append(tile);
    rowTiles.push(tile);
  }
  boardEl.append(row);
  rowNodes.push(row);
  tileNodes.push(rowTiles);
}

// Build QWERTY keyboard once.
const keyButtons = new Map();
for (let ri = 0; ri < KEY_ROWS.length; ri++) {
  const rowEl = document.createElement('div');
  rowEl.className = ri === 1 ? 'kb-row indent' : 'kb-row';
  for (const code of KEY_ROWS[ri]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = code.length > 1 ? 'key wide' : 'key';
    btn.dataset.key = code;
    if (code === 'BACK') {
      btn.textContent = '⌫';
      btn.setAttribute('aria-label', 'Delete');
    } else if (code === 'ENTER') {
      btn.textContent = 'ENTER';
    } else {
      btn.textContent = code;
    }
    btn.addEventListener('click', () => handleKey(code));
    rowEl.append(btn);
    keyButtons.set(code, btn);
  }
  keyboardEl.append(rowEl);
}

function hideToast() {
  const toast = el('toast');
  if (!toast) return;
  try {
    if (typeof toast.hidePopover === 'function' && toast.matches(':popover-open')) {
      toast.hidePopover();
    }
  } catch {}
  toast.hidden = true;
}

function showToast(msg, duration = 1800) {
  const toast = el('toast');
  const starter = el('starterBar');
  clearTimeout(toastTimer);
  hideToast();
  toast.textContent = msg;
  toast.hidden = false;
  starter.hidden = true;
  try {
    if (typeof toast.showPopover === 'function') toast.showPopover();
  } catch {}
  if (duration > 0) {
    toastTimer = setTimeout(() => {
      hideToast();
      updateStarterBar();
    }, duration);
  }
}

function showPrefsStatus(msg, duration = 3000) {
  const node = el('prefsStatus');
  if (!node) return;
  clearTimeout(prefsStatusTimer);
  node.textContent = msg;
  if (duration > 0) {
    prefsStatusTimer = setTimeout(() => {
      node.textContent = '';
    }, duration);
  }
}

function updateStarterBar() {
  const board = state[mode];
  const toast = el('toast');
  const starter = el('starterBar');
  const totalPlayed = state.stats.daily.played + state.stats.practice.played;
  starter.hidden = totalPlayed > 0 || !toast.hidden || board.status !== 'playing' || board.guesses.length > 0 || board.current.length > 0;
}

function applyThemePrefs() {
  document.documentElement.dataset.contrast = state.prefs.contrast ? 'high' : 'normal';
  el('prefContrast').checked = state.prefs.contrast;
  el('prefHard').checked = state.prefs.hard;
  el('prefStrict').checked = state.prefs.strict;
}

function computeKeyStates(board) {
  const map = Object.create(null);
  for (const guess of board.guesses) {
    const evals = evaluateGuess(guess, board.answer);
    for (let i = 0; i < WORD_LEN; i++) {
      const ch = guess[i];
      const next = evals[i];
      if (!map[ch] || RANK[next] > RANK[map[ch]]) map[ch] = next;
    }
  }
  return map;
}

function renderBoard(skipKeyboard = false) {
  const board = state[mode];
  for (let r = 0; r < MAX_ROWS; r++) {
    rowNodes[r].classList.remove('shake');
    const isSubmitted = r < board.guesses.length;
    const isActive = r === board.guesses.length && board.status === 'playing';
    const word = isSubmitted ? board.guesses[r] : (isActive ? board.current : '');
    const evals = isSubmitted ? evaluateGuess(word, board.answer) : null;
    for (let c = 0; c < WORD_LEN; c++) {
      const tile = tileNodes[r][c];
      const ch = word[c] || '';
      tile.textContent = ch;
      tile.className = 'tile';
      if (evals) {
        tile.classList.add(evals[c]);
        const labelKey = evals[c] === 'correct' ? 'stateCorrect' : evals[c] === 'present' ? 'statePresent' : 'stateAbsent';
        tile.setAttribute('aria-label', `${ch}, ${t(labelKey)}`);
      } else if (ch) {
        tile.classList.add('filled');
        tile.setAttribute('aria-label', ch);
      } else {
        if (isActive && c === word.length && word.length < WORD_LEN) {
          tile.classList.add('cursor');
        }
        tile.setAttribute('aria-label', t('stateEmpty'));
      }
    }
  }
  if (!skipKeyboard) renderKeyboard(board);
  renderSubbar();
  updateStarterBar();
}

function renderKeyboard(board = state[mode]) {
  const map = computeKeyStates(board);
  for (const [code, btn] of keyButtons) {
    if (code.length > 1) continue;
    btn.className = 'key';
    if (map[code]) btn.classList.add(map[code]);
  }
}

function renderSubbar() {
  const board = state[mode];
  el('modeDaily').setAttribute('aria-selected', String(mode === 'daily'));
  el('modePractice').setAttribute('aria-selected', String(mode === 'practice'));
  const finished = board.status !== 'playing';
  const badge = el('puzzleBadge');
  if (mode === 'daily') {
    badge.hidden = false;
    badge.textContent = t('puzzleDaily').replace('{n}', String(board.dayNumber).padStart(3, '0'));
  } else {
    const pid = board.puzzleId || getPracticeIdForWord(board.answer);
    badge.hidden = finished;
    badge.textContent = t('puzzlePracticeId').replace('{n}', String(pid).padStart(4, '0'));
  }
  el('quickShareBtn').hidden = !finished;
  el('quickNextBtn').hidden = !(mode === 'practice' && finished);
  const canGiveUp = mode === 'practice' && board.status === 'playing' && board.guesses.length > 0;
  el('giveUpBtn').hidden = !canGiveUp;
  if (!giveUpConfirmTimer) {
    el('giveUpBtn').textContent = t('giveUp');
    el('giveUpBtn').classList.remove('confirming');
  }
}

function checkHardMode(guess, board) {
  for (const prev of board.guesses) {
    const evals = evaluateGuess(prev, board.answer);
    for (let i = 0; i < WORD_LEN; i++) {
      if (evals[i] === 'correct' && guess[i] !== prev[i]) {
        return t('toastHardCorrect').replace('{pos}', String(i + 1)).replace('{letter}', prev[i]);
      }
    }
    const required = Object.create(null);
    for (let i = 0; i < WORD_LEN; i++) {
      if (evals[i] === 'correct' || evals[i] === 'present') {
        required[prev[i]] = (required[prev[i]] || 0) + 1;
      }
    }
    const counts = Object.create(null);
    for (let i = 0; i < WORD_LEN; i++) {
      counts[guess[i]] = (counts[guess[i]] || 0) + 1;
    }
    for (const [ch, minCount] of Object.entries(required)) {
      if ((counts[ch] || 0) < minCount) {
        return t('toastHardPresent').replace('{letter}', ch);
      }
    }
  }
  return '';
}

function shakeRow(rowIndex) {
  const row = rowNodes[rowIndex];
  if (!row) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
}

function recordOutcome(targetMode, won, guessCount) {
  const board = state[targetMode];
  const s = state.stats[targetMode];
  if (targetMode === 'daily') {
    if (s.lastDailyCompleted === board.dayKey) return;
    s.lastDailyCompleted = board.dayKey;
  }
  s.played++;
  if (won) {
    s.wins++;
    s.streak++;
    if (s.streak > s.maxStreak) s.maxStreak = s.streak;
    if (guessCount >= 1 && guessCount <= MAX_ROWS) s.dist[guessCount - 1]++;
  } else {
    s.streak = 0;
  }
  s.streakHistory.push(s.streak);
  if (s.streakHistory.length > MAX_STREAK_HISTORY) {
    s.streakHistory = s.streakHistory.slice(-MAX_STREAK_HISTORY);
  }
}

function buildShareText(targetMode = mode) {
  const board = state[targetMode];
  const score = board.status === 'won' ? `${board.guesses.length}/${MAX_ROWS}` : `X/${MAX_ROWS}`;
  const pidStr = String(board.puzzleId || getPracticeIdForWord(board.answer)).padStart(4, '0');
  const header = targetMode === 'daily'
    ? `Word Guess Daily #${String(board.dayNumber).padStart(3, '0')} ${score}${state.prefs.hard ? '*' : ''}`
    : `Word Guess Practice #${pidStr} ${score}${state.prefs.hard ? '*' : ''}`;
  const squares = state.prefs.contrast
    ? { correct: '🟧', present: '🟦', absent: '⬜' }
    : { correct: '🟩', present: '🟨', absent: '⬜' };
  const grid = board.guesses.map(g => evaluateGuess(g, board.answer).map(s => squares[s]).join('')).join('\n');
  const shareUrl = targetMode === 'practice' ? `${PUBLIC_URL}?p=${pidStr}` : PUBLIC_URL;
  return `${header}\n\n${grid}\n\n${shareUrl}`;
}

async function copyShare(targetMode = mode) {
  const board = state[targetMode];
  if (board.status === 'playing') {
    showToast(t('toastNothingToShare'));
    return;
  }
  const text = buildShareText(targetMode);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw Error('clipboard-unavailable');
    }
    showToast(t('toastCopied'));
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) throw Error('execCommand-failed');
      showToast(t('toastCopied'));
    } catch {
      showToast(t('toastCopyFail'), 2600);
      openStats(targetMode);
    }
  }
}

function submitGuess() {
  const board = state[mode];
  if (board.status !== 'playing' || animating) return;
  const guess = board.current;
  const rowIndex = board.guesses.length;
  if (guess.length < WORD_LEN) {
    shakeRow(rowIndex);
    showToast(t('toastNotEnough'));
    return;
  }
  if (state.prefs.strict && !VALID_SET.has(guess)) {
    shakeRow(rowIndex);
    showToast(t('toastNotInList'));
    return;
  }
  if (state.prefs.hard) {
    const violation = checkHardMode(guess, board);
    if (violation) {
      shakeRow(rowIndex);
      showToast(violation);
      return;
    }
  }

  const evals = evaluateGuess(guess, board.answer);
  board.guesses.push(guess);
  board.current = '';
  const won = guess === board.answer;
  const lost = !won && board.guesses.length >= MAX_ROWS;
  if (won || lost) {
    board.status = won ? 'won' : 'lost';
    recordOutcome(mode, won, board.guesses.length);
  }
  saveState();
  updateStarterBar();

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    renderBoard(false);
    finishSubmitFeedback(won, lost, rowIndex, board.guesses.length);
    return;
  }

  animating = true;
  const step = 120;
  for (let c = 0; c < WORD_LEN; c++) {
    const tile = tileNodes[rowIndex][c];
    tile.textContent = guess[c];
    setTimeout(() => {
      tile.classList.add('flip');
      setTimeout(() => {
        tile.classList.remove('filled');
        tile.classList.add(evals[c]);
        const labelKey = evals[c] === 'correct' ? 'stateCorrect' : evals[c] === 'present' ? 'statePresent' : 'stateAbsent';
        tile.setAttribute('aria-label', `${guess[c]}, ${t(labelKey)}`);
      }, 220);
    }, c * step);
  }

  const revealDone = WORD_LEN * step + 420;
  setTimeout(() => {
    animating = false;
    renderKeyboard(board);
    renderSubbar();
    finishSubmitFeedback(won, lost, rowIndex, board.guesses.length);
  }, revealDone);
}

function finishSubmitFeedback(won, lost, rowIndex, guessCount) {
  if (won) {
    showToast(t('win' + guessCount), 2200);
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion) {
      for (let c = 0; c < WORD_LEN; c++) {
        setTimeout(() => tileNodes[rowIndex][c].classList.add('bounce'), c * 75);
      }
    }
    setTimeout(() => openStats(mode), reduceMotion ? 320 : 950);
  } else if (lost) {
    showToast(`${t('losePrefix')} ${state[mode].answer}`, 3000);
    setTimeout(() => openStats(mode), 900);
  }
}

function handleKey(code) {
  if (animating) return;
  const board = state[mode];
  if (board.status !== 'playing') {
    if (code === 'ENTER' && mode === 'practice') startNextPractice();
    return;
  }
  if (code === 'ENTER') {
    submitGuess();
  } else if (code === 'BACK') {
    if (board.current.length > 0) {
      board.current = board.current.slice(0, -1);
      saveState();
      renderBoard(true);
    }
  } else if (/^[A-Z]$/.test(code) && board.current.length < WORD_LEN) {
    const col = board.current.length;
    const row = board.guesses.length;
    board.current += code;
    saveState();
    renderBoard(true);
    const tile = tileNodes[row]?.[col];
    if (tile) {
      tile.classList.remove('pop');
      void tile.offsetWidth;
      tile.classList.add('pop');
    }
  }
}

function startNextPractice() {
  const next = pickPracticeWord(state.recentPractice);
  state.practice = newBoard(next, '', 0, getPracticeIdForWord(next));
  state.recentPractice.push(next);
  if (state.recentPractice.length > 100) state.recentPractice = state.recentPractice.slice(-100);
  saveState();
  mode = 'practice';
  if (statsDialog.open) statsDialog.close();
  renderBoard(false);
  showToast(t('toastNewPractice'), 1400);
}

function refreshDailyIfNeeded(notify = false) {
  const today = getTodayInfo();
  if (state.daily.dayKey === today.key) return false;
  state.daily = newBoard(today.answer, today.key, today.dayNumber, 0);
  saveState();
  if (mode === 'daily') {
    renderBoard(false);
    if (notify) showToast(t('toastNewDaily'), 2200);
  }
  if (statsDialog.open && statsTab === 'daily') renderStatsDialog();
  return true;
}

function switchMode(nextMode) {
  if (animating || mode === nextMode) return;
  mode = nextMode;
  clearTimeout(giveUpConfirmTimer);
  giveUpConfirmTimer = null;
  if (mode === 'daily') refreshDailyIfNeeded(false);
  renderBoard(false);
}

function renderStreakCurve(history) {
  const wrap = el('curveWrap');
  wrap.textContent = '';
  el('curveHeading').textContent = t('curveTitle').replace('{n}', String(MAX_STREAK_HISTORY));
  if (!history.length) {
    const p = document.createElement('p');
    p.className = 'curve-empty';
    p.textContent = t('curveEmpty');
    wrap.append(p);
    return;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const w = 320;
  const h = 86;
  const padX = 10;
  const padY = 12;
  const maxVal = Math.max(1, ...history);
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', el('curveHeading').textContent);

  const pts = history.map((val, i) => {
    const x = history.length === 1 ? w / 2 : padX + (i / (history.length - 1)) * (w - padX * 2);
    const y = h - padY - (val / maxVal) * (h - padY * 2);
    return [x, y];
  });

  // Subtle baseline
  const base = document.createElementNS(ns, 'line');
  base.setAttribute('x1', String(padX));
  base.setAttribute('x2', String(w - padX));
  base.setAttribute('y1', String(h - padY));
  base.setAttribute('y2', String(h - padY));
  base.setAttribute('stroke', 'var(--line-strong)');
  base.setAttribute('stroke-width', '1');
  svg.append(base);

  if (pts.length > 1) {
    const areaD = `M ${pts[0][0].toFixed(1)} ${(h - padY).toFixed(1)} ` +
      pts.map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') +
      ` L ${pts.at(-1)[0].toFixed(1)} ${(h - padY).toFixed(1)} Z`;
    const area = document.createElementNS(ns, 'path');
    area.setAttribute('d', areaD);
    area.setAttribute('fill', 'var(--correct)');
    area.setAttribute('opacity', '0.18');
    svg.append(area);

    const line = document.createElementNS(ns, 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', 'var(--correct)');
    line.setAttribute('stroke-width', '2.4');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('points', pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    svg.append(line);
  }

  for (let i = 0; i < pts.length; i++) {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', pts[i][0].toFixed(1));
    dot.setAttribute('cy', pts[i][1].toFixed(1));
    dot.setAttribute('r', i === pts.length - 1 ? '4' : '2.4');
    dot.setAttribute('fill', history[i] > 0 ? 'var(--correct)' : 'var(--absent)');
    svg.append(dot);
  }

  const maxLabel = document.createElementNS(ns, 'text');
  maxLabel.setAttribute('x', String(padX));
  maxLabel.setAttribute('y', '11');
  maxLabel.setAttribute('font-size', '10');
  maxLabel.setAttribute('fill', 'var(--ink-soft)');
  maxLabel.textContent = String(maxVal);
  svg.append(maxLabel);

  wrap.append(svg);
}

function updateCountdown() {
  if (refreshDailyIfNeeded(true)) return;
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diff = Math.max(0, Math.floor((nextMidnight - now) / 1000));
  const hh = String(Math.floor(diff / 3600)).padStart(2, '0');
  const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
  const ss = String(diff % 60).padStart(2, '0');
  el('countdown').textContent = `${hh}:${mm}:${ss}`;
  if (diff === 0) setTimeout(() => refreshDailyIfNeeded(true), 1000);
}

function renderStatsDialog() {
  const board = state[statsTab];
  const s = state.stats[statsTab];
  el('statsTabDaily').setAttribute('aria-selected', String(statsTab === 'daily'));
  el('statsTabPractice').setAttribute('aria-selected', String(statsTab === 'practice'));

  el('statPlayed').textContent = String(s.played);
  el('statWinRate').textContent = s.played ? String(Math.round((s.wins / s.played) * 100)) : '0';
  el('statStreak').textContent = String(s.streak);
  el('statMaxStreak').textContent = String(s.maxStreak);

  const distChart = el('distChart');
  distChart.textContent = '';
  const maxDist = Math.max(1, ...s.dist);
  const highlightIdx = board.status === 'won' ? board.guesses.length - 1 : -1;
  for (let i = 0; i < MAX_ROWS; i++) {
    const row = document.createElement('div');
    row.className = 'dist-row';
    const num = document.createElement('span');
    num.className = 'dist-num';
    num.textContent = String(i + 1);
    const track = document.createElement('div');
    track.className = 'dist-track';
    const bar = document.createElement('div');
    bar.className = i === highlightIdx ? 'dist-bar highlight' : 'dist-bar';
    const pct = s.dist[i] ? Math.max(10, Math.round((s.dist[i] / maxDist) * 100)) : 0;
    bar.style.width = `${Math.max(10, pct)}%`;
    bar.textContent = String(s.dist[i]);
    track.append(bar);
    row.append(num, track);
    distChart.append(row);
  }

  renderStreakCurve(s.streakHistory);

  const roundBox = el('roundResult');
  const finished = board.status !== 'playing';
  roundBox.hidden = !finished;
  clearInterval(countdownTimer);
  countdownTimer = null;

  if (finished) {
    el('resultMessage').textContent = board.status === 'won'
      ? t('win' + board.guesses.length)
      : t('losePrefix') + ' ' + board.answer;
    el('answerReveal').hidden = false;
    el('answerWord').textContent = board.answer;
    el('dictLink').setAttribute('href', 'https://dictionary.cambridge.org/dictionary/english/' + board.answer.toLowerCase());
    el('sharePreview').textContent = buildShareText(statsTab);
    el('nextPracticeBtn').hidden = statsTab !== 'practice';
    el('countdownBox').hidden = statsTab !== 'daily';
    if (statsTab === 'daily') {
      updateCountdown();
      countdownTimer = setInterval(updateCountdown, 1000);
    }
  }
}

function openStats(tab = mode) {
  statsTab = tab;
  renderStatsDialog();
  if (!statsDialog.open) statsDialog.showModal();
}

function translate() {
  const code = activeLang();
  const dict = messages[code] || messages.en;
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = dict.appTitle;
  language.options[0].textContent = dict.auto;
  language.value = choice || 'auto';
  el('language').setAttribute('aria-label', dict.language);
  el('help').setAttribute('aria-label', dict.help);
  el('statsBtn').setAttribute('aria-label', dict.stats);
  el('close').setAttribute('aria-label', dict.close);
  el('closeStats').setAttribute('aria-label', dict.close);
  el('moreAppsLink').setAttribute('href', 'https://peterkuo.github.io/webApps/');
  el('moreAppsLink').setAttribute('aria-label', dict.moreAppsLabel);
  boardEl.setAttribute('aria-label', dict.boardLabel);
  keyboardEl.setAttribute('aria-label', dict.keyboardLabel);
  keyButtons.get('ENTER').textContent = dict.enter;
  keyButtons.get('BACK').setAttribute('aria-label', dict.backspace);
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = dict[node.dataset.text] || messages.en[node.dataset.text] || '';
  }
  for (const node of document.querySelectorAll('[data-rich]')) {
    renderRichText(node, dict[node.dataset.rich] || messages.en[node.dataset.rich] || '');
  }
  renderBoard(false);
  if (statsDialog.open) renderStatsDialog();
}

// Event bindings
language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(STORAGE_LANG_KEY, choice);
    else localStorage.removeItem(STORAGE_LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  language.blur();
  translate();
};

window.addEventListener('languagechange', () => {
  if (!choice) translate();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshDailyIfNeeded(true);
});

el('modeDaily').onclick = () => switchMode('daily');
el('modePractice').onclick = () => switchMode('practice');
el('statsBtn').onclick = () => openStats(mode);
el('help').onclick = () => {
  if (el('prefsStatus')) el('prefsStatus').textContent = '';
  helpDialog.showModal();
};
el('statsTabDaily').onclick = () => { statsTab = 'daily'; renderStatsDialog(); };
el('statsTabPractice').onclick = () => { statsTab = 'practice'; renderStatsDialog(); };
el('shareBtn').onclick = () => copyShare(statsTab);
el('quickShareBtn').onclick = () => copyShare(mode);
el('nextPracticeBtn').onclick = () => startNextPractice();
el('quickNextBtn').onclick = () => startNextPractice();
el('errorReloadBtn').onclick = () => {
  el('errorBanner').hidden = true;
  animating = false;
  state = loadState();
  applyThemePrefs();
  renderBoard(false);
};

el('sampleBtn').onclick = () => {
  const board = state[mode];
  if (board.status !== 'playing' || board.guesses.length > 0 || animating) return;
  board.current = STARTER_SAMPLE;
  saveState();
  renderBoard(true);
};

el('giveUpBtn').onclick = () => {
  const board = state.practice;
  if (mode !== 'practice' || board.status !== 'playing' || animating) return;
  if (!giveUpConfirmTimer) {
    el('giveUpBtn').textContent = t('confirmGiveUp');
    el('giveUpBtn').classList.add('confirming');
    giveUpConfirmTimer = setTimeout(() => {
      giveUpConfirmTimer = null;
      renderSubbar();
    }, 3500);
    return;
  }
  clearTimeout(giveUpConfirmTimer);
  giveUpConfirmTimer = null;
  board.status = 'lost';
  recordOutcome('practice', false, 0);
  saveState();
  renderBoard(false);
  openStats('practice');
};

el('prefContrast').onchange = e => {
  state.prefs.contrast = e.target.checked;
  saveState();
  applyThemePrefs();
  if (statsDialog.open) renderStatsDialog();
};

el('prefHard').onchange = e => {
  const board = state[mode];
  if (e.target.checked && board.status === 'playing' && board.guesses.length > 0) {
    showPrefsStatus(t('toastHardLock'), 3200);
    showToast(t('toastHardLock'), 2200);
  }
  state.prefs.hard = e.target.checked;
  saveState();
};

el('prefStrict').onchange = e => {
  state.prefs.strict = e.target.checked;
  saveState();
};

el('resetDataBtn').onclick = () => {
  if (!resetConfirmTimer) {
    el('resetDataBtn').textContent = t('resetConfirm');
    el('resetDataBtn').classList.add('confirming');
    resetConfirmTimer = setTimeout(() => {
      resetConfirmTimer = null;
      el('resetDataBtn').textContent = t('resetData');
      el('resetDataBtn').classList.remove('confirming');
    }, 3500);
    return;
  }
  clearTimeout(resetConfirmTimer);
  resetConfirmTimer = null;
  const keepPrefs = { ...state.prefs };
  state = defaultState();
  state.prefs = keepPrefs;
  saveState();
  el('resetDataBtn').textContent = t('resetData');
  el('resetDataBtn').classList.remove('confirming');
  renderBoard(false);
  showPrefsStatus(t('toastResetDone'), 3000);
  showToast(t('toastResetDone'), 1800);
};

statsDialog.addEventListener('close', () => {
  clearInterval(countdownTimer);
  countdownTimer = null;
});

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '?' && !helpDialog.open && !statsDialog.open) {
    e.preventDefault();
    if (el('prefsStatus')) el('prefsStatus').textContent = '';
    helpDialog.showModal();
    return;
  }
  if (statsDialog.open) {
    if (e.key === 'Enter' && statsTab === 'practice' && state.practice.status !== 'playing') {
      const activeId = e.target?.id;
      const activeTag = e.target?.tagName;
      if (activeId !== 'shareBtn' && activeTag !== 'A' && activeTag !== 'SUMMARY') {
        e.preventDefault();
        startNextPractice();
      }
    }
    return;
  }
  if (helpDialog.open) return;
  const targetTag = e.target?.tagName;
  if (targetTag === 'SELECT' || targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;
  if (e.key === 'Enter') {
    if (targetTag === 'BUTTON') return;
    e.preventDefault();
    handleKey('ENTER');
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    handleKey('BACK');
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    e.preventDefault();
    handleKey(e.key.toUpperCase());
  }
});

applyThemePrefs();
translate();
if (initialChallengeId) {
  showToast(t('toastChallengeLoaded').replace('{n}', String(initialChallengeId).padStart(4, '0')), 2200);
}
