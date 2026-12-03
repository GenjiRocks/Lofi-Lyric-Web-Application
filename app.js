/* =========================================================
   Lofi Live-Code Lyric Studio
   ========================================================= */

let lyricCues = [];
let uploadedObjectUrl = null;

// DOM Elements
const media = document.getElementById('bgAudio');
const lofiCanvas = document.getElementById('lofiCanvas');
const lofiCtx = lofiCanvas.getContext('2d');
const particleCanvas = document.getElementById('particleTextCanvas');
const particleCtx = particleCanvas.getContext('2d');
const vizCanvas = document.getElementById('visualizerCanvas');
const vizCtx = vizCanvas.getContext('2d');

const codeContent = document.getElementById('codeContent').querySelector('code');
const liveBadge = document.getElementById('liveBadge');
const fpsVal = document.getElementById('fpsVal');
const bassVal = document.getElementById('bassVal');
const cueVal = document.getElementById('cueVal');

const vinylDisc = document.getElementById('vinylDisc');
const lyricHero = document.getElementById('lyricHero');
const lyricReflection = document.getElementById('lyricReflection');
const prevLineEl = document.getElementById('prevLine');
const nextLineEl = document.getElementById('nextLine');
const startOverlay = document.getElementById('startOverlay');

const playPauseBtn = document.getElementById('playPauseBtn');
const playIcon = document.getElementById('playIcon');
const pauseIcon = document.getElementById('pauseIcon');
const rewindBtn = document.getElementById('rewindBtn');
const forwardBtn = document.getElementById('forwardBtn');
const loopBtn = document.getElementById('loopBtn');
const muteBtn = document.getElementById('muteBtn');
const volIcon = document.getElementById('volIcon');
const muteIcon = document.getElementById('muteIcon');
const volumeSlider = document.getElementById('volumeSlider');
const seekSlider = document.getElementById('seekSlider');
const cueMarkers = document.getElementById('cueMarkers');
const currentTimeEl = document.getElementById('currentTime');
const durationTimeEl = document.getElementById('durationTime');

const animModeSelect = document.getElementById('animModeSelect');
const cinemaBtn = document.getElementById('cinemaBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const restoreHudBtn = document.getElementById('restoreHudBtn');
const trackTitleEl = document.getElementById('trackTitle');
const uploadBtn = document.getElementById('uploadBtn');
const overlayUploadBtn = document.getElementById('overlayUploadBtn');
const songUploadInput = document.getElementById('songUploadInput');
const renderOverlay = document.getElementById('renderOverlay');
const renderTitle = document.getElementById('renderTitle');
const renderStatus = document.getElementById('renderStatus');
const renderTimer = document.getElementById('renderTimer');
const renderCodeBox = document.getElementById('renderCodeBox');
const renderCodeLog = document.getElementById('renderCodeLog').querySelector('code');

// App State
let audioCtx = null;
let analyser = null;
let freqData = null;
let audioInitialized = false;

let activeCueIndex = -1;
let isSeeking = false;
let bassEnergy = 0;
let trebleEnergy = 0;
let lastCodeRender = 0;
let frameCount = 0;
let lastFpsTime = performance.now();
let lastFrameTime = performance.now();
let vinylAngle = 0;
let lastSeekVal = 0;
let scrubDir = null;
let scrubSpeed = 0;
let lastScrubSfxTime = 0;
let noiseBuffer = null;
let isDjScrubbing = false;
let djLastAngle = 0;
let wasPlayingBeforeScrub = false;

// Visual Entities
const embers = [];
const shootingStars = [];
const textParticles = [];
let skylineBuildings = [];

/* =========================================================
   Audio Setup & Playback Controls
   ========================================================= */
function initAudioGraph() {
  if (audioInitialized) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioCtx = new AudioContextClass();
    const source = audioCtx.createMediaElementSource(media);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
    freqData = new Uint8Array(analyser.frequencyBinCount);

    // Pre-build short noise buffer for vinyl scrub / tape wind sound
    noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.08, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.45));
    }

    audioInitialized = true;
  } catch {
    // Graceful fallback if Web Audio graph cannot attach
  }
}

function playScrubSound(delta) {
  const now = performance.now();
  if (now - lastScrubSfxTime < 38) return;
  lastScrubSfxTime = now;

  initAudioGraph();
  if (!audioCtx || !noiseBuffer) return;
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  const speed = Math.min(1, Math.abs(delta) / 1.2);
  if (speed < 0.015) return;

  const src = audioCtx.createBufferSource();
  src.buffer = noiseBuffer;
  src.playbackRate.value = 0.75 + speed * 1.4;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = delta >= 0 ? 900 + speed * 1600 : 650 + speed * 1100;
  filter.Q.value = 3.2;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.05 + speed * 0.11, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.065);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
}

async function startPlayback() {
  initAudioGraph();
  if (audioCtx && audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  try {
    await media.play();
    startOverlay.classList.add('is-dismissed');
  } catch {
    // Browser blocked autoplay; overlay remains visible
  }
}

function togglePlayPause() {
  if (media.paused) {
    startPlayback();
  } else {
    media.pause();
  }
}

function updatePlayStateUI() {
  const playing = !media.paused && !media.ended;
  document.body.classList.toggle('is-playing', playing);
  playIcon.classList.toggle('hidden', playing);
  pauseIcon.classList.toggle('hidden', !playing);
  playPauseBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  liveBadge.textContent = playing ? 'RENDERING' : 'PAUSED';
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function renderCueMarkers() {
  const total = media.duration || 0;
  cueMarkers.innerHTML = '';
  if (!total) return;
  lyricCues.forEach((cue, idx) => {
    if (idx % 2 === 0) {
      const tick = document.createElement('span');
      tick.className = 'cue-tick';
      tick.style.left = `${(cue.start / total) * 100}%`;
      cueMarkers.appendChild(tick);
    }
  });
}

/* =========================================================
   Live Code Renderer (Left Pane)
   ========================================================= */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightLine(raw) {
  let html = escapeHtml(raw);
  if (raw.trim().startsWith('//')) {
    return `<span class="tok-com">${html}</span>`;
  }
  html = html.replace(
    /('[^']*')/g,
    '<span class="tok-str">$1</span>'
  );
  html = html.replace(
    /\b(const|let|await|if|else|return|true|false|null)\b/g,
    '<span class="tok-kw">$1</span>'
  );
  html = html.replace(
    /\b(renderLyric|mirrorWater|pulseHalo|scatterParticles|drawSkyline|syncAudio|scrubVinyl|ffprobe|decodeToMono16kHz|WhisperModel|transcribe|emitCue|uploadAudio)\b/g,
    '<span class="tok-fn">$1</span>'
  );
  html = html.replace(
    /\b(text|style|progress|bass|treble|glow|dissolve|time|fps|dir|speed|angle|prev|current|next|at)\b(?=\s*:)/g,
    '<span class="tok-prop">$1</span>'
  );
  html = html.replace(
    /\b(\d+\.\d+|\d+)\b/g,
    '<span class="tok-num">$1</span>'
  );
  return html;
}

function updateLiveCode(time) {
  const cue = activeCueIndex >= 0 ? lyricCues[activeCueIndex] : null;
  const style = cue ? resolveStyle(cue) : 'ambient';
  const progress = cue
    ? Math.min(1, Math.max(0, (time - cue.start) / (cue.end - cue.start)))
    : 0;
  const glowPx = (16 + bassEnergy * 28).toFixed(1);

  let prevIdx = activeCueIndex > 0 ? activeCueIndex - 1 : -1;
  if (activeCueIndex === -1) {
    for (let i = lyricCues.length - 1; i >= 0; i--) {
      if (lyricCues[i].end < time) {
        prevIdx = i;
        break;
      }
    }
  }
  const nextIdx = activeCueIndex !== -1
    ? (activeCueIndex + 1 < lyricCues.length ? activeCueIndex + 1 : -1)
    : getNextCueIndex(time);

  const prevText = prevIdx >= 0 ? `'${lyricCues[prevIdx].text}'` : 'null';
  const currText = cue ? `'${cue.text}'` : 'null';
  const nextText = nextIdx >= 0 ? `'${lyricCues[nextIdx].text}'` : 'null';

  const lines = cue
    ? [
        `// Live frame @ ${time.toFixed(2)}s`,
        `const lyrics = {`,
        `  prev: ${prevText},`,
        `  current: ${currText},`,
        `  next: ${nextText}`,
        `};`,
        ``,
        `const cue = { style: '${style}', progress: ${progress.toFixed(2)}, dissolve: ${cue.dissolve} };`,
        `const audio = syncAudio({ bass: ${bassEnergy.toFixed(2)}, treble: ${trebleEnergy.toFixed(2)} });`,
        ``,
        `pulseHalo({ scale: ${(1 + bassEnergy * 0.09).toFixed(3)}, glow: ${glowPx} });`,
        `renderLyric(lyrics.current, {`,
        `  mode: cue.style,`,
        `  chars: ${cue.text.length},`,
        `  mirrorWater: true`,
        `});`,
        cue.dissolve && progress > 0.78
          ? `scatterParticles({ count: 64, drift: 'up' });`
          : `drawSkyline({ shimmer: ${(0.2 + bassEnergy * 0.6).toFixed(2)} });`,
      ]
    : [
        `// ${lyricCues.length ? 'Between lyrics' : 'Waiting for track'} @ ${time.toFixed(2)}s`,
        `const lyrics = {`,
        `  prev: ${prevText},`,
        `  current: null,`,
        `  next: ${nextText}`,
        `};`,
        ``,
        `const audio = syncAudio({ bass: ${bassEnergy.toFixed(2)}, treble: ${trebleEnergy.toFixed(2)} });`,
        `pulseHalo({ scale: ${(1 + bassEnergy * 0.09).toFixed(3)}, glow: ${glowPx} });`,
        `drawSkyline({`,
        `  ferrisWheel: 'rotating',`,
        `  shimmer: ${(0.2 + bassEnergy * 0.6).toFixed(2)}`,
        `});`,
        `scatterParticles({ count: ${textParticles.length}, drift: 'up' });`,
      ];

  if (isSeeking && scrubDir) {
    lines.push(
      `scrubVinyl({ dir: '${scrubDir}', speed: ${scrubSpeed.toFixed(2)}, angle: ${Math.round(vinylAngle % 360)} });`
    );
  }

  const activeLineIdx = isSeeking && scrubDir
    ? lines.length - 1
    : cue
      ? 3
      : 4;

  codeContent.innerHTML = lines
    .map((line, i) => {
      const cls = i === activeLineIdx ? 'code-line is-active' : 'code-line';
      return `<div class="${cls}"><span class="line-num">${i + 1}</span><span class="line-text">${highlightLine(line) || '&nbsp;'}</span></div>`;
    })
    .join('');

  bassVal.textContent = bassEnergy.toFixed(2);
  cueVal.textContent = activeCueIndex >= 0 ? `#${activeCueIndex + 1}/${lyricCues.length}` : 'INSTR';
}

/* =========================================================
   Lyric Engine (Right Pane)
   ========================================================= */
function findCueIndexAt(time) {
  for (let i = 0; i < lyricCues.length; i++) {
    if (time >= lyricCues[i].start && time <= lyricCues[i].end) {
      return i;
    }
  }
  return -1;
}

function getNextCueIndex(time) {
  for (let i = 0; i < lyricCues.length; i++) {
    if (lyricCues[i].start > time) return i;
  }
  return -1;
}

function resolveStyle(cue) {
  const mode = animModeSelect.value;
  return mode === 'auto' ? cue.style : mode;
}

function spawnDissolveParticles() {
  const rect = particleCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const spreadW = Math.min(rect.width * 0.68, 420);

  for (let i = 0; i < 64; i++) {
    textParticles.push({
      x: cx + (Math.random() - 0.5) * spreadW,
      y: cy + (Math.random() - 0.5) * 34,
      vx: (Math.random() - 0.5) * 2.4,
      vy: -0.4 - Math.random() * 1.6,
      size: 1.2 + Math.random() * 2.4,
      alpha: 0.9,
      decay: 0.012 + Math.random() * 0.016,
      warm: Math.random() > 0.45,
    });
  }
}

function renderLyricCue(cue) {
  const style = resolveStyle(cue);
  lyricHero.className = `lyric-hero anim-${style}`;
  if (style === 'typewriter') {
    lyricHero.classList.add('with-cursor');
  }
  lyricHero.innerHTML = '';
  lyricReflection.textContent = cue.text;
  lyricReflection.style.opacity = '1';

  const chars = [...cue.text];
  const stepMs = style === 'typewriter' ? 48 : 34;

  chars.forEach((ch, idx) => {
    const span = document.createElement('span');
    span.className = ch === ' ' ? 'lyric-char space' : 'lyric-char';
    span.textContent = ch === ' ' ? '\u00A0' : ch;
    span.dataset.char = ch;
    span.style.animationDelay = `${idx * stepMs}ms`;
    if (style === 'scatter') {
      span.style.setProperty('--rx', `${(Math.random() - 0.5) * 28}px`);
      span.style.setProperty('--ry', `${(Math.random() - 0.5) * 24}px`);
    }
    lyricHero.appendChild(span);
  });
}

function updateLyrics(time) {
  const idx = findCueIndexAt(time);

  if (idx !== activeCueIndex) {
    const prevCue = activeCueIndex >= 0 ? lyricCues[activeCueIndex] : null;
    if (prevCue && prevCue.dissolve && idx === -1) {
      spawnDissolveParticles();
    }

    activeCueIndex = idx;

    if (idx === -1) {
      lyricHero.classList.add('is-exiting');
      lyricReflection.style.opacity = '0';
      setTimeout(() => {
        if (activeCueIndex === -1) {
          lyricHero.innerHTML = '';
          lyricReflection.textContent = '';
          lyricHero.className = 'lyric-hero is-idle';
        }
      }, 260);
    } else {
      renderLyricCue(lyricCues[idx]);
    }
  }

  let prevIdx = idx > 0 ? idx - 1 : -1;
  if (idx === -1) {
    for (let i = lyricCues.length - 1; i >= 0; i--) {
      if (lyricCues[i].end < time) {
        prevIdx = i;
        break;
      }
    }
  }
  const nextIdx = idx !== -1 ? (idx + 1 < lyricCues.length ? idx + 1 : -1) : getNextCueIndex(time);

  prevLineEl.textContent = prevIdx >= 0 ? lyricCues[prevIdx].text : '';
  nextLineEl.textContent = nextIdx >= 0 ? lyricCues[nextIdx].text : '';
}

/* =========================================================
   Procedural Lofi Skyline & Audio-Reactive Canvas
   ========================================================= */
function buildSkyline(width, height) {
  skylineBuildings = [];
  const horizonY = height * 0.62;
  let x = -10;
  while (x < width + 20) {
    const w = 22 + Math.random() * 44;
    const h = 45 + Math.random() * (height * 0.28);
    const windows = [];
    const cols = Math.max(1, Math.floor((w - 8) / 7));
    const rows = Math.max(2, Math.floor((h - 14) / 10));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Math.random() > 0.64) {
          windows.push({
            rx: 5 + c * 7,
            ry: 8 + r * 10,
            warm: Math.random() > 0.35,
          });
        }
      }
    }
    skylineBuildings.push({ x, y: horizonY - h, w, h, windows });
    x += w + (Math.random() * 4 - 1);
  }
}

function initEmbers(width, height) {
  embers.length = 0;
  for (let i = 0; i < 65; i++) {
    embers.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.8,
      vy: -0.15 - Math.random() * 0.35,
      vx: (Math.random() - 0.5) * 0.2,
      alpha: 0.2 + Math.random() * 0.55,
    });
  }
}

function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  lofiCanvas.width = window.innerWidth * dpr;
  lofiCanvas.height = window.innerHeight * dpr;
  lofiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  buildSkyline(window.innerWidth, window.innerHeight);
  initEmbers(window.innerWidth, window.innerHeight);

  const pRect = particleCanvas.getBoundingClientRect();
  particleCanvas.width = pRect.width * dpr;
  particleCanvas.height = pRect.height * dpr;
  particleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const vRect = vizCanvas.getBoundingClientRect();
  vizCanvas.width = vRect.width * dpr;
  vizCanvas.height = vRect.height * dpr;
  vizCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawSkylineScene(t) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const horizonY = h * 0.62;

  const cycle = 0.5 + 0.5 * Math.sin(t * 0.35);
  const warmAlpha = 0.16 + cycle * 0.22 + bassEnergy * 0.22;

  const skyGrad = lofiCtx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, '#05060b');
  skyGrad.addColorStop(0.55, '#12101d');
  skyGrad.addColorStop(1, `rgba(210, 108, 58, ${warmAlpha})`);
  lofiCtx.fillStyle = skyGrad;
  lofiCtx.fillRect(0, 0, w, horizonY);

  // Occasional shooting star in the upper night sky
  if (Math.random() < 0.008 && shootingStars.length < 2) {
    shootingStars.push({
      x: w * (0.35 + Math.random() * 0.55),
      y: h * (0.06 + Math.random() * 0.2),
      vx: -4.5 - Math.random() * 2.5,
      vy: 1.8 + Math.random() * 1.2,
      life: 1,
    });
  }

  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const s = shootingStars[i];
    lofiCtx.strokeStyle = `rgba(255, 224, 190, ${s.life * 0.65})`;
    lofiCtx.lineWidth = 1.4;
    lofiCtx.beginPath();
    lofiCtx.moveTo(s.x, s.y);
    lofiCtx.lineTo(s.x - s.vx * 6, s.y - s.vy * 6);
    lofiCtx.stroke();
    s.x += s.vx;
    s.y += s.vy;
    s.life -= 0.025;
    if (s.life <= 0) shootingStars.splice(i, 1);
  }

  // Ferris wheel silhouette
  const wheelX = w * 0.82;
  const wheelY = horizonY - Math.min(w, h) * 0.13;
  const wheelR = Math.min(w, h) * 0.095;
  lofiCtx.save();
  lofiCtx.strokeStyle = `rgba(232, 135, 75, ${0.14 + bassEnergy * 0.18})`;
  lofiCtx.lineWidth = 1.5;
  lofiCtx.beginPath();
  lofiCtx.arc(wheelX, wheelY, wheelR, 0, Math.PI * 2);
  lofiCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = t * 0.08 + (i * Math.PI) / 6;
    lofiCtx.beginPath();
    lofiCtx.moveTo(wheelX, wheelY);
    lofiCtx.lineTo(wheelX + Math.cos(angle) * wheelR, wheelY + Math.sin(angle) * wheelR);
    lofiCtx.stroke();
  }
  lofiCtx.restore();

  // Skyline buildings
  skylineBuildings.forEach((b) => {
    lofiCtx.fillStyle = '#08090f';
    lofiCtx.fillRect(b.x, b.y, b.w, b.h);
    b.windows.forEach((win) => {
      lofiCtx.fillStyle = win.warm
        ? `rgba(240, 165, 95, ${0.22 + bassEnergy * 0.25})`
        : 'rgba(205, 220, 255, 0.14)';
      lofiCtx.fillRect(b.x + win.rx, b.y + win.ry, 2.5, 4);
    });
  });

  // Water & shimmering reflection
  const waterGrad = lofiCtx.createLinearGradient(0, horizonY, 0, h);
  waterGrad.addColorStop(0, `rgba(195, 100, 56, ${warmAlpha * 0.55})`);
  waterGrad.addColorStop(0.25, '#0b0c14');
  waterGrad.addColorStop(1, '#040508');
  lofiCtx.fillStyle = waterGrad;
  lofiCtx.fillRect(0, horizonY, w, h - horizonY);

  for (let i = 0; i < 24; i++) {
    const ry = horizonY + 8 + i * ((h - horizonY) / 24);
    const wave = Math.sin(t * 1.4 + i * 0.7) * 18;
    const barW = (30 + (i % 5) * 26) * (1 + bassEnergy * 0.5);
    lofiCtx.fillStyle = `rgba(232, 135, 75, ${0.03 + (1 - i / 24) * 0.08})`;
    lofiCtx.fillRect(w * 0.68 - barW / 2 + wave, ry, barW, 1.5);
  }

  // Drifting ambient embers
  embers.forEach((e) => {
    e.y += e.vy * (1 + trebleEnergy * 1.8);
    e.x += e.vx + Math.sin(t + e.y * 0.02) * 0.15;
    if (e.y < -10) {
      e.y = h + 10;
      e.x = Math.random() * w;
    }
    lofiCtx.fillStyle = `rgba(255, 214, 175, ${e.alpha * (0.65 + bassEnergy * 0.45)})`;
    lofiCtx.beginPath();
    lofiCtx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    lofiCtx.fill();
  });
}

function drawTextParticles() {
  const rect = particleCanvas.getBoundingClientRect();
  particleCtx.clearRect(0, 0, rect.width, rect.height);
  for (let i = textParticles.length - 1; i >= 0; i--) {
    const p = textParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.alpha -= p.decay;
    if (p.alpha <= 0) {
      textParticles.splice(i, 1);
      continue;
    }
    particleCtx.fillStyle = p.warm
      ? `rgba(232, 135, 75, ${p.alpha})`
      : `rgba(255, 255, 255, ${p.alpha})`;
    particleCtx.beginPath();
    particleCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    particleCtx.fill();
  }
}

function drawVisualizer() {
  const rect = vizCanvas.getBoundingClientRect();
  vizCtx.clearRect(0, 0, rect.width, rect.height);
  const barCount = 48;
  const gap = 4;
  const barW = (rect.width - gap * (barCount - 1)) / barCount;

  for (let i = 0; i < barCount; i++) {
    let val = 0.08;
    if (freqData && !media.paused) {
      const bin = Math.floor((i / barCount) * (freqData.length * 0.65));
      val = Math.max(0.08, freqData[bin] / 255);
    } else if (!media.paused) {
      val = 0.15 + 0.25 * Math.abs(Math.sin(performance.now() * 0.004 + i * 0.35));
    }

    const barH = Math.max(2, val * rect.height);
    const x = i * (barW + gap);
    const y = rect.height - barH;
    vizCtx.fillStyle = `rgba(232, 135, 75, ${0.28 + val * 0.62})`;
    vizCtx.beginPath();
    vizCtx.roundRect(x, y, barW, barH, 2);
    vizCtx.fill();
  }
}

/* =========================================================
   Main Animation Loop
   ========================================================= */
function tick(now) {
  const t = now * 0.001;
  const dt = Math.min(0.05, (now - lastFrameTime) * 0.001);
  lastFrameTime = now;

  if (!media.paused && !isSeeking) {
    vinylAngle += dt * (360 / 14);
    vinylDisc.style.setProperty('--vinyl-angle', `${vinylAngle.toFixed(2)}deg`);
  }

  frameCount++;
  if (now - lastFpsTime >= 500) {
    const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
    fpsVal.textContent = fps;
    frameCount = 0;
    lastFpsTime = now;
  }

  if (analyser && freqData && !media.paused) {
    analyser.getByteFrequencyData(freqData);
    let bassSum = 0;
    let trebleSum = 0;
    for (let i = 0; i < 10; i++) bassSum += freqData[i];
    for (let i = 20; i < 55; i++) trebleSum += freqData[i];
    bassEnergy = bassSum / (10 * 255);
    trebleEnergy = trebleSum / (35 * 255);
  } else {
    bassEnergy *= 0.92;
    trebleEnergy *= 0.92;
  }

  document.documentElement.style.setProperty('--bass-energy', bassEnergy.toFixed(3));

  drawSkylineScene(t);
  drawTextParticles();
  drawVisualizer();

  if (!media.paused) {
    updateLyrics(media.currentTime);
    if (!isSeeking) {
      seekSlider.value = media.currentTime;
      currentTimeEl.textContent = formatTime(media.currentTime);
    }
  }

  if (now - lastCodeRender > 95) {
    updateLiveCode(media.currentTime || 0);
    lastCodeRender = now;
  }

  requestAnimationFrame(tick);
}

/* =========================================================
   Event Listeners
   ========================================================= */
media.loop = true;
media.volume = Number(volumeSlider.value);

media.addEventListener('loadedmetadata', () => {
  seekSlider.max = media.duration || 0;
  durationTimeEl.textContent = formatTime(media.duration);
  renderCueMarkers();
});

media.addEventListener('play', updatePlayStateUI);
media.addEventListener('pause', updatePlayStateUI);
media.addEventListener('ended', updatePlayStateUI);

startOverlay.addEventListener('click', () => {
  if (!media.src) {
    songUploadInput.click();
  } else {
    startPlayback();
  }
});

playPauseBtn.addEventListener('click', () => {
  if (!media.src) {
    songUploadInput.click();
  } else {
    togglePlayPause();
  }
});

rewindBtn.addEventListener('click', () => {
  if (!media.src) return;
  media.currentTime = Math.max(0, media.currentTime - 5);
  updateLyrics(media.currentTime);
  updateLiveCode(media.currentTime);
  currentTimeEl.textContent = formatTime(media.currentTime);
  seekSlider.value = media.currentTime;
});

forwardBtn.addEventListener('click', () => {
  if (!media.src) return;
  media.currentTime = Math.min(media.duration || 0, media.currentTime + 5);
  updateLyrics(media.currentTime);
  updateLiveCode(media.currentTime);
  currentTimeEl.textContent = formatTime(media.currentTime);
  seekSlider.value = media.currentTime;
});

loopBtn.addEventListener('click', () => {
  media.loop = !media.loop;
  loopBtn.classList.toggle('active', media.loop);
});

muteBtn.addEventListener('click', () => {
  media.muted = !media.muted;
  volIcon.classList.toggle('hidden', media.muted);
  muteIcon.classList.toggle('hidden', !media.muted);
});

volumeSlider.addEventListener('input', (e) => {
  media.volume = Number(e.target.value);
  if (media.volume > 0 && media.muted) {
    media.muted = false;
    volIcon.classList.remove('hidden');
    muteIcon.classList.add('hidden');
  }
});

seekSlider.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  if (!isSeeking) {
    lastSeekVal = media.currentTime || val;
    isSeeking = true;
    vinylDisc.classList.add('is-scrubbing');
  }

  const delta = val - lastSeekVal;
  lastSeekVal = val;

  if (Math.abs(delta) > 0.001) {
    scrubDir = delta >= 0 ? 'wind' : 'rewind';
    scrubSpeed = Math.min(9.99, Math.abs(delta) * 12);
    vinylAngle += delta * 52;
    vinylDisc.style.setProperty('--vinyl-angle', `${vinylAngle.toFixed(2)}deg`);
    liveBadge.textContent = delta >= 0 ? 'WINDING' : 'REWINDING';
    playScrubSound(delta);
  }

  media.currentTime = val;
  currentTimeEl.textContent = formatTime(val);
  updateLyrics(val);
  updateLiveCode(val);
});

seekSlider.addEventListener('change', (e) => {
  const val = Number(e.target.value);
  media.currentTime = val;
  isSeeking = false;
  scrubDir = null;
  scrubSpeed = 0;
  vinylDisc.classList.remove('is-scrubbing');
  updatePlayStateUI();
  updateLyrics(val);
  updateLiveCode(val);
});

/* Direct DJ Turntable Platter Dragging */
function getPointerAngle(e) {
  const rect = vinylDisc.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  return Math.atan2(e.clientY - cy, e.clientX - cx);
}

vinylDisc.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  initAudioGraph();
  isDjScrubbing = true;
  isSeeking = true;
  wasPlayingBeforeScrub = !media.paused;
  if (wasPlayingBeforeScrub) {
    media.pause();
  }
  djLastAngle = getPointerAngle(e);
  vinylDisc.classList.add('is-scrubbing');
  vinylDisc.setPointerCapture(e.pointerId);
});

vinylDisc.addEventListener('pointermove', (e) => {
  if (!isDjScrubbing) return;
  const angle = getPointerAngle(e);
  let dRad = angle - djLastAngle;
  if (dRad > Math.PI) dRad -= Math.PI * 2;
  if (dRad < -Math.PI) dRad += Math.PI * 2;
  djLastAngle = angle;

  if (Math.abs(dRad) < 0.0005) return;

  // Rotate platter & map 1 full rotation (2π) to 6 seconds of audio
  const dDeg = dRad * (180 / Math.PI);
  vinylAngle += dDeg;
  vinylDisc.style.setProperty('--vinyl-angle', `${vinylAngle.toFixed(2)}deg`);

  const dTime = (dRad / (Math.PI * 2)) * 6;
  const duration = media.duration || 0;
  if (!duration) return;
  const nextTime = Math.max(0, Math.min(duration, (media.currentTime || 0) + dTime));

  scrubDir = dTime >= 0 ? 'wind' : 'rewind';
  scrubSpeed = Math.min(9.99, Math.abs(dTime) * 14);
  liveBadge.textContent = dTime >= 0 ? 'WINDING' : 'REWINDING';

  playScrubSound(dTime * 1.4);

  media.currentTime = nextTime;
  seekSlider.value = nextTime;
  currentTimeEl.textContent = formatTime(nextTime);
  updateLyrics(nextTime);
  updateLiveCode(nextTime);
});

function endDjScrub(e) {
  if (!isDjScrubbing) return;
  isDjScrubbing = false;
  isSeeking = false;
  scrubDir = null;
  scrubSpeed = 0;
  vinylDisc.classList.remove('is-scrubbing');
  if (e && vinylDisc.hasPointerCapture?.(e.pointerId)) {
    vinylDisc.releasePointerCapture(e.pointerId);
  }
  if (wasPlayingBeforeScrub) {
    media.play().catch(() => {});
  } else {
    updatePlayStateUI();
  }
  updateLiveCode(media.currentTime || 0);
}

vinylDisc.addEventListener('pointerup', endDjScrub);
vinylDisc.addEventListener('pointercancel', endDjScrub);

animModeSelect.addEventListener('change', () => {
  if (activeCueIndex >= 0) {
    renderLyricCue(lyricCues[activeCueIndex]);
  }
  updateLiveCode(media.currentTime || 0);
});

/* =========================================================
   Song Upload & Live Lyric Extraction
   ========================================================= */
async function handleSongUpload(file) {
  if (!file) return;
  media.pause();

  const startedAt = performance.now();
  renderTitle.textContent = `Extracting "${file.name}"`;
  renderStatus.textContent = 'Streaming live extraction pipeline...';
  renderTimer.textContent = '0s';
  renderCodeLog.innerHTML = '';
  renderOverlay.classList.remove('hidden');

  let logLineCount = 0;
  function appendCodeLog(rawLine, isActive = false) {
    logLineCount++;
    const prevActive = renderCodeLog.querySelector('.code-line.is-active');
    if (prevActive) prevActive.classList.remove('is-active');
    const div = document.createElement('div');
    div.className = isActive ? 'code-line is-active' : 'code-line';
    div.innerHTML = `<span class="line-num">${logLineCount}</span><span class="line-text">${highlightLine(rawLine) || '&nbsp;'}</span>`;
    renderCodeLog.appendChild(div);
    renderCodeBox.scrollTop = renderCodeBox.scrollHeight;
  }

  appendCodeLog(`// Uploading ${(file.size / (1024 * 1024)).toFixed(2)} MB`, false);
  appendCodeLog(`const stream = await uploadAudio('${file.name}');`, true);

  const timerId = setInterval(() => {
    const secs = Math.floor((performance.now() - startedAt) / 1000);
    renderTimer.textContent = `${secs}s`;
  }, 500);

  try {
    const primaryUrl = '/api/transcribe?stream=1';
    let res = await fetch(primaryUrl, {
      method: 'POST',
      headers: {
        'X-Filename': encodeURIComponent(file.name),
      },
      body: file,
    });

    if ((res.status === 404 || res.status === 405 || res.status === 501) && window.location.port !== '8765') {
      res = await fetch('http://localhost:8765/api/transcribe?stream=1', {
        method: 'POST',
        headers: {
          'X-Filename': encodeURIComponent(file.name),
        },
        body: file,
      });
    }

    if (!res.ok) {
      const errText = await res.text();
      let errMsg = `Backend server returned HTTP ${res.status}. Run ".venv/bin/python server.py".`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed.error) errMsg = parsed.error;
      } catch {}
      throw new Error(errMsg);
    }

    let data = null;
    const reader = res.body?.getReader();
    if (reader) {
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          if (!raw.trim()) continue;
          const evt = JSON.parse(raw);
          if (evt.type === 'code') {
            appendCodeLog(evt.line, true);
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Transcription failed');
          } else if (evt.type === 'done') {
            data = evt;
          }
        }
      }
      if (buffer.trim()) {
        const evt = JSON.parse(buffer);
        if (evt.type === 'done') data = evt;
      }
    } else {
      data = await res.json();
    }

    if (!data) {
      throw new Error('No transcription result received.');
    }

    appendCodeLog(`// Ready: ${data.cues?.length || 0} lyric cues extracted (${data.language || 'auto'})`, true);

    const cues = Array.isArray(data.cues) && data.cues.length
      ? data.cues
      : [
          {
            start: 0.5,
            end: Math.max(4, (data.duration || 12) - 0.5),
            text: 'INSTRUMENTAL VIBES',
            style: 'scatter',
            dissolve: true,
          },
        ];

    lyricCues = cues;
    activeCueIndex = -1;
    vinylAngle = 0;
    vinylDisc.style.setProperty('--vinyl-angle', '0deg');
    lyricHero.innerHTML = '';
    lyricReflection.textContent = '';
    prevLineEl.textContent = '';
    nextLineEl.textContent = '';

    trackTitleEl.textContent = data.title || file.name;
    document.title = `${trackTitleEl.textContent} — Lofi Live-Code Lyric Studio`;

    if (uploadedObjectUrl) {
      URL.revokeObjectURL(uploadedObjectUrl);
    }
    uploadedObjectUrl = URL.createObjectURL(file);
    media.src = uploadedObjectUrl;
    media.load();

    renderOverlay.classList.add('hidden');
    startOverlay.classList.add('is-dismissed');
    updateLiveCode(0);
    await startPlayback();
  } catch (err) {
    renderTitle.textContent = 'Extraction Failed';
    renderStatus.textContent = err.message || 'Could not process this audio file.';
    setTimeout(() => renderOverlay.classList.add('hidden'), 2600);
  } finally {
    clearInterval(timerId);
  }
}

uploadBtn.addEventListener('click', () => songUploadInput.click());
overlayUploadBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  songUploadInput.click();
});

songUploadInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleSongUpload(file);
  e.target.value = '';
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('drag-over');
});

window.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) {
    document.body.classList.remove('drag-over');
  }
});

window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('drag-over');
  const file = e.dataTransfer?.files?.[0];
  if (file) handleSongUpload(file);
});

function toggleCinemaMode() {
  const active = document.body.classList.toggle('cinema-mode');
  restoreHudBtn.classList.toggle('hidden', !active);
}

cinemaBtn.addEventListener('click', toggleCinemaMode);
restoreHudBtn.addEventListener('click', toggleCinemaMode);

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlayPause();
  } else if (e.code === 'ArrowLeft') {
    rewindBtn.click();
  } else if (e.code === 'ArrowRight') {
    forwardBtn.click();
  } else if (e.key.toLowerCase() === 'm') {
    muteBtn.click();
  } else if (e.key.toLowerCase() === 'l') {
    loopBtn.click();
  } else if (e.key.toLowerCase() === 'h') {
    toggleCinemaMode();
  } else if (e.key.toLowerCase() === 'f') {
    fullscreenBtn.click();
  }
});

window.addEventListener('resize', resizeCanvases);
resizeCanvases();
renderCueMarkers();
updateLiveCode(0);
requestAnimationFrame(tick);
