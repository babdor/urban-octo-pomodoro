'use strict';

// ── Config ───────────────────────────────────────────────────────────────────

const MODES = {
  work:        { label: 'Focus Time',   accent: '#e63946', glow: 'rgba(230,57,70,0.35)' },
  'short-break': { label: 'Short Break', accent: '#2a9d8f', glow: 'rgba(42,157,143,0.35)' },
  'long-break':  { label: 'Long Break',  accent: '#457b9d', glow: 'rgba(69,123,157,0.35)' },
};

let durations = {
  work:          25 * 60,
  'short-break':  5 * 60,
  'long-break':  15 * 60,
};

// ── State ────────────────────────────────────────────────────────────────────

let currentMode   = 'work';
let timeLeft      = durations.work;
let intervalId    = null;
let isRunning     = false;
let sessionsDone  = 0;   // completed work sessions this cycle
let autoControl   = true;
let autoStart     = false;
let ytPlayer      = null;
let ytApiReady    = false;
let ytReady       = false;   // true once onReady fires for the current player
let ytPlayPending = false;   // play was requested before onReady fired
let pendingLoad   = null;    // { videoId, listId } to load once API is ready

// ── DOM refs ─────────────────────────────────────────────────────────────────

const timerEl         = document.getElementById('timer');
const sessionLabelEl  = document.getElementById('session-label');
const sessionCountEl  = document.getElementById('session-count');
const startBtn        = document.getElementById('start-btn');
const resetBtn        = document.getElementById('reset-btn');
const ringFill        = document.querySelector('.ring-fill');
const settingsToggle  = document.getElementById('settings-toggle');
const settingsPanel   = document.getElementById('settings-panel');
const playlistInput   = document.getElementById('playlist-url');
const loadBtn         = document.getElementById('load-btn');
const placeholder     = document.getElementById('player-placeholder');
const dots            = [1, 2, 3, 4].map(i => document.getElementById(`dot-${i}`));

// ── Progress Ring ────────────────────────────────────────────────────────────

const RADIUS       = 96;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
ringFill.style.strokeDasharray  = CIRCUMFERENCE;
ringFill.style.strokeDashoffset = 0;

function setRing(timeLeft, totalTime) {
  const pct    = totalTime > 0 ? timeLeft / totalTime : 0;
  const offset = CIRCUMFERENCE * (1 - pct);
  ringFill.style.strokeDashoffset = offset;
}

// ── Utilities ────────────────────────────────────────────────────────────────

function fmt(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function setAccent(mode) {
  const { accent, glow } = MODES[mode];
  document.documentElement.style.setProperty('--accent', accent);
  document.documentElement.style.setProperty('--accent-glow', glow);
}

function updateDots() {
  dots.forEach((dot, i) => {
    const pos = i + 1; // 1-indexed
    dot.classList.remove('active', 'done');
    const current = (sessionsDone % 4) + 1;
    if (pos < current)  dot.classList.add('done');
    if (pos === current) dot.classList.add('active');
  });
  sessionCountEl.textContent = (sessionsDone % 4) + 1;
}

function updateDisplay() {
  timerEl.textContent         = fmt(timeLeft);
  sessionLabelEl.textContent  = MODES[currentMode].label;
  document.title              = `${fmt(timeLeft)} · ${MODES[currentMode].label}`;
  setRing(timeLeft, durations[currentMode]);
}

// ── Audio notification ───────────────────────────────────────────────────────

function playBeep(freq = 880, duration = 0.4) {
  try {
    const AudioCtx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    const ctx  = new AudioCtx();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}

function notify(title, body) {
  if (Notification && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '' });
  }
  playBeep();
}

// ── Mode switching ───────────────────────────────────────────────────────────

function switchMode(mode, startImmediately = false) {
  // Stop any running timer first
  clearInterval(intervalId);
  intervalId = null;
  isRunning  = false;
  startBtn.textContent = 'Start';
  ringFill.classList.remove('running');

  currentMode = mode;
  timeLeft    = durations[mode];

  // Update mode buttons
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  setAccent(mode);
  updateDisplay();
  updateDots();

  // YouTube control
  if (autoControl) {
    if (mode === 'work') ytPlay(); else ytPause();
  }

  if (startImmediately) {
    startTimer();
  }
}

// ── Timer logic ──────────────────────────────────────────────────────────────

function startTimer() {
  if (isRunning) {
    // Pause
    clearInterval(intervalId);
    intervalId   = null;
    isRunning    = false;
    startBtn.textContent = 'Resume';
    ringFill.classList.remove('running');
    if (autoControl) ytPause();
  } else {
    // Start / Resume
    isRunning = true;
    startBtn.textContent = 'Pause';
    ringFill.classList.add('running');
    if (autoControl) ytPlay();

    intervalId = setInterval(() => {
      if (timeLeft <= 0) {
        clearInterval(intervalId);
        intervalId = null;
        isRunning  = false;
        startBtn.textContent = 'Start';
        ringFill.classList.remove('running');
        onTimerComplete();
        return;
      }
      timeLeft--;
      updateDisplay();
    }, 1000);
  }
}

function resetTimer() {
  clearInterval(intervalId);
  intervalId   = null;
  isRunning    = false;
  timeLeft     = durations[currentMode];
  startBtn.textContent = 'Start';
  ringFill.classList.remove('running');
  if (autoControl) ytPause();
  updateDisplay();
}

function onTimerComplete() {
  if (currentMode === 'work') {
    sessionsDone++;
    const isLongBreak = sessionsDone % 4 === 0;
    notify(
      isLongBreak ? 'Long Break Time!' : 'Short Break Time!',
      isLongBreak ? 'Great work! Take 15 minutes.' : 'Nice! Take a 5-minute break.'
    );
    switchMode(isLongBreak ? 'long-break' : 'short-break', autoStart);
  } else {
    notify('Back to Work!', 'Break is over — stay focused!');
    switchMode('work', autoStart);
  }
}

// ── Video Queue ───────────────────────────────────────────────────────────────

let videoQueue      = []; // { id, videoId, title, thumb }
let nowPlayingQId   = null;
let recentlyPlayed  = []; // { videoId, title } — newest first, max 3

const queueListEl   = document.getElementById('queue-list');
const queueInputEl  = document.getElementById('queue-input');
const queueCountEl  = document.getElementById('queue-count');
const recentSection = document.getElementById('recent-section');
const recentListEl  = document.getElementById('recent-list');

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Recently Played ───────────────────────────────────────────────────────────

function addToRecentlyPlayed(videoId, title) {
  if (!videoId) return;
  // Don't duplicate what's already first
  if (recentlyPlayed.length > 0 && recentlyPlayed[0].videoId === videoId) return;
  // Remove stale entry for this video if it exists elsewhere
  recentlyPlayed = recentlyPlayed.filter(v => v.videoId !== videoId);
  recentlyPlayed.unshift({ videoId, title: title || videoId });
  recentlyPlayed = recentlyPlayed.slice(0, 3);
  renderRecentlyPlayed();
  persist();
}

function renderRecentlyPlayed() {
  if (recentlyPlayed.length === 0) {
    recentSection.classList.remove('visible');
    return;
  }
  recentSection.classList.add('visible');
  recentListEl.innerHTML = recentlyPlayed.map(v => `
    <li class="recent-item" data-video-id="${v.videoId}">
      <img class="recent-thumb" src="https://img.youtube.com/vi/${v.videoId}/mqdefault.jpg" alt="">
      <span class="recent-title">${escapeHtml(v.title)}</span>
      <span class="recent-play">▶</span>
    </li>`).join('');
}

recentListEl.addEventListener('click', e => {
  const item = e.target.closest('.recent-item[data-video-id]');
  if (!item) return;
  const videoId = item.dataset.videoId;
  if (ytPlayer && ytReady) {
    ytPlayer.loadVideoById(videoId);
  } else if (ytApiReady) {
    createPlayer(videoId, null, isRunning && autoControl);
  }
});

function thumbUrl(videoId) {
  return `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
}

async function fetchTitle(videoId) {
  try {
    const res  = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
    );
    const data = await res.json();
    return data.title || null;
  } catch (_) { return null; }
}

function renderQueue() {
  if (videoQueue.length === 0) {
    queueListEl.innerHTML = '<li class="queue-empty">Queue is empty — add videos above and they\'ll play in order</li>';
    queueCountEl.textContent = '';
    return;
  }

  queueListEl.innerHTML = videoQueue.map((v, i) => {
    const isPlaying = v.id === nowPlayingQId;
    const badge     = isPlaying ? '<span class="queue-badge">Now Playing</span>' : (i === 0 && nowPlayingQId === null ? '<span class="queue-badge">Up Next</span>' : '');
    return `
      <li class="queue-item${isPlaying ? ' playing' : ''}" data-id="${v.id}">
        <img class="queue-thumb" src="${thumbUrl(v.videoId)}"
             alt="" onerror="this.style.display='none'">
        <div class="queue-info">
          ${badge}
          <span class="queue-title${v.title ? '' : ' loading'}">${escapeHtml(v.title || 'Loading…')}</span>
        </div>
        <div class="queue-actions">
          <button class="queue-btn play" data-action="play"  title="Play now">▶</button>
          <button class="queue-btn"      data-action="up"    title="Move up">↑</button>
          <button class="queue-btn"      data-action="down"  title="Move down">↓</button>
          <button class="queue-btn del"  data-action="del"   title="Remove">×</button>
        </div>
      </li>`;
  }).join('');

  const upcoming = videoQueue.filter(v => v.id !== nowPlayingQId).length;
  queueCountEl.textContent = upcoming > 0 ? `${upcoming} upcoming` : '';
}

async function addToQueue(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return;

  // Only individual videos go into the queue
  const videoId = (trimmed.match(/[?&]v=([A-Za-z0-9_-]{11})/) || [])[1]
               || (/^[A-Za-z0-9_-]{11}$/.test(trimmed) ? trimmed : null);

  if (!videoId) {
    queueInputEl.style.borderColor = '#e63946';
    setTimeout(() => { queueInputEl.style.borderColor = ''; }, 1500);
    return;
  }

  const item = { id: Date.now(), videoId, title: null, thumb: thumbUrl(videoId) };
  videoQueue.push(item);
  renderQueue();
  persist();

  // Fetch title in background, update when ready
  const title = await fetchTitle(videoId);
  if (title) {
    const found = videoQueue.find(v => v.id === item.id);
    if (found) { found.title = title; renderQueue(); persist(); }
  }

  // If nothing is playing, start this video immediately
  if (!nowPlayingQId && ytApiReady) {
    playQueueItem(item.id);
  }
}

function playQueueItem(id) {
  const item = videoQueue.find(v => v.id === id);
  if (!item) return;

  nowPlayingQId = id;
  renderQueue();

  if (ytPlayer && ytReady) {
    ytPlayer.loadVideoById(item.videoId);
  } else if (ytApiReady) {
    // Create player for this video
    createPlayer(item.videoId, null);
  } else {
    // Queue play for when API is ready
    pendingLoad = { videoId: item.videoId, listId: null };
  }
}

// Called from onStateChange when a video ends — advance the queue
function onQueueVideoEnded() {
  if (nowPlayingQId === null) return;

  const idx = videoQueue.findIndex(v => v.id === nowPlayingQId);
  // Remove played item
  if (idx !== -1) videoQueue.splice(idx, 1);
  nowPlayingQId = null;

  if (videoQueue.length > 0) {
    playQueueItem(videoQueue[0].id);
  } else {
    renderQueue();
  }
  persist();
}

// Event delegation on queue list
queueListEl.addEventListener('click', e => {
  const btn  = e.target.closest('[data-action]');
  const item = e.target.closest('.queue-item[data-id]');
  if (!btn || !item) return;

  const id  = Number(item.dataset.id);
  const idx = videoQueue.findIndex(v => v.id === id);
  if (idx === -1) return;

  const action = btn.dataset.action;
  if (action === 'play') {
    playQueueItem(id);
  } else if (action === 'del') {
    if (nowPlayingQId === id) nowPlayingQId = null;
    videoQueue.splice(idx, 1);
    renderQueue();
    persist();
  } else if (action === 'up' && idx > 0) {
    [videoQueue[idx - 1], videoQueue[idx]] = [videoQueue[idx], videoQueue[idx - 1]];
    renderQueue(); persist();
  } else if (action === 'down' && idx < videoQueue.length - 1) {
    [videoQueue[idx], videoQueue[idx + 1]] = [videoQueue[idx + 1], videoQueue[idx]];
    renderQueue(); persist();
  }
});

document.getElementById('queue-add-btn').addEventListener('click', () => {
  addToQueue(queueInputEl.value);
  queueInputEl.value = '';
});

queueInputEl.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    addToQueue(queueInputEl.value);
    queueInputEl.value = '';
  }
});

// ── Persistence ──────────────────────────────────────────────────────────────

const STORAGE_KEY = 'pomodoroFlow';

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      work:        durations.work / 60,
      shortBreak:  durations['short-break'] / 60,
      longBreak:   durations['long-break'] / 60,
      autoControl,
      autoStart,
      playlistUrl: playlistInput.value.trim(),
      videoQueue,
      recentlyPlayed,
    }));
  } catch (_) {}
}

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);

    if (s.work)       durations.work          = s.work * 60;
    if (s.shortBreak) durations['short-break'] = s.shortBreak * 60;
    if (s.longBreak)  durations['long-break']  = s.longBreak * 60;
    if (typeof s.autoControl === 'boolean') autoControl = s.autoControl;
    if (typeof s.autoStart   === 'boolean') autoStart   = s.autoStart;

    document.getElementById('work-duration').value        = s.work       || 25;
    document.getElementById('short-break-duration').value = s.shortBreak || 5;
    document.getElementById('long-break-duration').value  = s.longBreak  || 15;
    document.getElementById('auto-control').checked       = autoControl;
    document.getElementById('auto-start').checked         = autoStart;

    if (s.playlistUrl) playlistInput.value = s.playlistUrl;

    // Restore queue (clear nowPlaying so first item shows as "Up Next")
    if (Array.isArray(s.videoQueue)) {
      videoQueue    = s.videoQueue;
      nowPlayingQId = null;
      renderQueue();
    }
    if (Array.isArray(s.recentlyPlayed)) {
      recentlyPlayed = s.recentlyPlayed;
      renderRecentlyPlayed();
    }
  } catch (_) {}
}

// ── YouTube helpers ───────────────────────────────────────────────────────────

function ytPlay() {
  if (!ytPlayer) {
    // Player doesn't exist yet — create it with autoplay:1 baked in
    if (!ytApiReady) return;
    const url = playlistInput.value.trim();
    if (url) {
      const { videoId, listId } = parseYouTubeUrl(url);
      if (videoId || listId) { createPlayer(videoId, listId, true); return; }
    }
    // Try queue first, then fall back to most recently played
    if (videoQueue.length > 0) {
      const first = videoQueue[0];
      nowPlayingQId = first.id;
      renderQueue();
      createPlayer(first.videoId, null, true);
      return;
    }
    if (recentlyPlayed.length > 0) {
      createPlayer(recentlyPlayed[0].videoId, null, true);
    }
    return;
  }
  // Player exists but iframe isn't ready yet — flag it; onReady will drain
  if (!ytReady) { ytPlayPending = true; return; }
  try { ytPlayer.playVideo(); } catch (_) {}
}

function ytPause() {
  ytPlayPending = false;
  if (!ytPlayer || !ytReady) return;
  try { ytPlayer.pauseVideo(); } catch (_) {}
}

// ── YouTube ──────────────────────────────────────────────────────────────────

// Returns { videoId, listId } — either or both may be null
function parseYouTubeUrl(raw) {
  const s       = raw.trim();
  const videoId = (s.match(/[?&]v=([A-Za-z0-9_-]{11})/) || [])[1] || null;
  const listId  = (s.match(/[?&]list=([A-Za-z0-9_-]+)/)  || [])[1] || null;

  // Bare 11-char video ID
  if (!videoId && !listId && /^[A-Za-z0-9_-]{11}$/.test(s)) return { videoId: s, listId: null };
  // Bare playlist ID (longer than 11 chars or starts with PL/RD/UU etc.)
  if (!videoId && !listId && /^[A-Za-z0-9_-]+$/.test(s))   return { videoId: null, listId: s };

  return { videoId, listId };
}

function buildPlayerVars(listId, autoplay = false) {
  const vars = { autoplay: autoplay ? 1 : 0, rel: 0, modestbranding: 1 };
  if (listId) { vars.listType = 'playlist'; vars.list = listId; }
  return vars;
}

// autoplay=true → bake autoplay:1 into playerVars so the iframe handles it
// natively (reliable across all browsers regardless of gesture context)
function createPlayer(videoId, listId, autoplay = false) {
  ytReady       = false;
  ytPlayPending = false;
  placeholder.style.display = 'none';
  const cfg = {
    width:  '100%',
    height: '100%',
    playerVars: buildPlayerVars(listId, autoplay),
    events: {
      onReady() {
        ytReady = true;
        // ytPlayPending means Start was clicked while player was still loading
        if (ytPlayPending) {
          ytPlayPending = false;
          try { ytPlayer.playVideo(); } catch (_) {}
        }
      },
      onStateChange(e) {
        if (e.data === 1) { // PLAYING — capture current video for history
          try {
            const d = ytPlayer.getVideoData();
            if (d && d.video_id) addToRecentlyPlayed(d.video_id, d.title);
          } catch (_) {}
        }
        if (e.data === 0 && videoQueue.length > 0) onQueueVideoEnded(); // ENDED
      },
      onError(e) { console.warn('YouTube player error:', e.data); },
    },
  };
  if (videoId) cfg.videoId = videoId;
  ytPlayer = new YT.Player('player', cfg);
}

function loadPlaylist() {
  const raw              = playlistInput.value.trim();
  const { videoId, listId } = parseYouTubeUrl(raw);

  if (!videoId && !listId) {
    playlistInput.style.borderColor = '#e63946';
    setTimeout(() => { playlistInput.style.borderColor = ''; }, 1500);
    return;
  }

  persist(); // save URL on valid load

  if (!ytApiReady) {
    pendingLoad = { videoId, listId };
    return;
  }

  placeholder.style.display = 'none';

  if (ytPlayer) {
    if (listId) {
      ytPlayer.loadPlaylist({ list: listId, listType: 'playlist' });
    } else {
      ytPlayer.loadVideoById(videoId);
    }
  } else {
    createPlayer(videoId, listId);
  }
}

// Called by the YouTube IFrame API when it finishes loading
window.onYouTubeIframeAPIReady = function () {
  ytApiReady = true;

  if (pendingLoad) {
    const { videoId, listId } = pendingLoad;
    createPlayer(videoId, listId, isRunning && autoControl);
    pendingLoad = null;
    return;
  }

  // Auto-restore: try saved playlist URL first, then first queue item
  const saved = playlistInput.value.trim();
  if (saved) {
    const { videoId, listId } = parseYouTubeUrl(saved);
    if (videoId || listId) { createPlayer(videoId, listId, false); return; }
  }
  if (videoQueue.length > 0) {
    createPlayer(videoQueue[0].videoId, null, false);
  }
};

// ── Event Listeners ──────────────────────────────────────────────────────────

startBtn.addEventListener('click', startTimer);
resetBtn.addEventListener('click', resetTimer);
loadBtn.addEventListener('click', loadPlaylist);

playlistInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') loadPlaylist();
});

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => switchMode(btn.dataset.mode));
});

// Next / Prev buttons
function skipNext() {
  if (videoQueue.length > 0) {
    if (nowPlayingQId !== null) {
      onQueueVideoEnded();
    } else {
      playQueueItem(videoQueue[0].id);
    }
    return;
  }
  // No queue — try native playlist next, then fall back to recently played
  if (ytPlayer && ytReady) {
    try { ytPlayer.nextVideo(); } catch (_) {}
    return;
  }
  if (recentlyPlayed.length > 0 && ytApiReady) {
    createPlayer(recentlyPlayed[0].videoId, null, isRunning && autoControl);
  }
}

function skipPrev() {
  // recentlyPlayed[0] = current, [1] = the one before it
  if (recentlyPlayed.length > 1) {
    const prev = recentlyPlayed[1];
    if (ytPlayer && ytReady) {
      ytPlayer.loadVideoById(prev.videoId);
    } else if (ytApiReady) {
      createPlayer(prev.videoId, null, isRunning && autoControl);
    }
  } else if (ytPlayer) {
    try { ytPlayer.previousVideo(); } catch (_) {}
  }
}

document.getElementById('next-btn').addEventListener('click', skipNext);
document.getElementById('prev-btn').addEventListener('click', skipPrev);

// Keyboard shortcut: Space = start/pause, N = next
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); startTimer(); }
  if (e.code === 'KeyR')  resetTimer();
  if (e.code === 'KeyN')  skipNext();
  if (e.code === 'KeyP')  skipPrev();
});

// Settings panel toggle
settingsToggle.addEventListener('click', () => {
  settingsPanel.classList.toggle('open');
});

// Close settings when clicking outside
document.addEventListener('click', e => {
  if (!settingsPanel.contains(e.target) && e.target !== settingsToggle) {
    settingsPanel.classList.remove('open');
  }
});

// Duration settings
document.getElementById('work-duration').addEventListener('change', e => {
  durations.work = Math.max(1, parseInt(e.target.value, 10) || 25) * 60;
  if (currentMode === 'work' && !isRunning) { timeLeft = durations.work; updateDisplay(); }
  persist();
});

document.getElementById('short-break-duration').addEventListener('change', e => {
  durations['short-break'] = Math.max(1, parseInt(e.target.value, 10) || 5) * 60;
  if (currentMode === 'short-break' && !isRunning) { timeLeft = durations['short-break']; updateDisplay(); }
  persist();
});

document.getElementById('long-break-duration').addEventListener('change', e => {
  durations['long-break'] = Math.max(1, parseInt(e.target.value, 10) || 15) * 60;
  if (currentMode === 'long-break' && !isRunning) { timeLeft = durations['long-break']; updateDisplay(); }
  persist();
});

document.getElementById('auto-control').addEventListener('change', e => {
  autoControl = e.target.checked;
  persist();
});

document.getElementById('auto-start').addEventListener('change', e => {
  autoStart = e.target.checked;
  persist();
});

// Request notification permission on first interaction
document.addEventListener('click', function askNotif() {
  if (Notification && Notification.permission === 'default') {
    Notification.requestPermission();
  }
  document.removeEventListener('click', askNotif);
}, { once: true });

// ── Init ─────────────────────────────────────────────────────────────────────

restore();                        // apply saved settings + playlist URL
timeLeft = durations[currentMode]; // re-sync after durations may have changed
setAccent('work');
updateDisplay();
updateDots();
