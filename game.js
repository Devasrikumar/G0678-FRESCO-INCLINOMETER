// Fresco Inclinometer - Renaissance Space Balancing Game

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// UI Elements
const hud = document.getElementById('hud');
const beamControls = document.getElementById('beam-controls');
const btnLeft = document.getElementById('btn-left');
const btnRight = document.getElementById('btn-right');
const startScreen = document.getElementById('start-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const menuBtn = document.getElementById('menu-btn');
const muteBtn = document.getElementById('mute-btn');

const tiltDisplay = document.getElementById('tilt-display');
const tiltBar = document.getElementById('tilt-bar');
const balanceStatus = document.getElementById('balance-status');
const beamAngleDisplay = document.getElementById('beam-angle-display');
const progressBar = document.getElementById('progress-bar');
const tierDisplay = document.getElementById('tier-display');
const scoreDisplay = document.getElementById('score-display');
const multDisplay = document.getElementById('mult-display');
const plasterTimerEl = document.getElementById('plaster-timer');
const gyroBar = document.getElementById('gyro-bar');
const bestScoreStart = document.getElementById('best-score-start');
const bestScoreEnd = document.getElementById('best-score-end');
const finalScoreEl = document.getElementById('final-score');
const finalTimeEl = document.getElementById('final-time');

// Audio Context (synthesized Web Audio)
let audioCtx = null;
let isMuted = false;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playTone(freq, duration, type = 'sine', vol = 0.1) {
  if (isMuted || !audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// Game State
const TIERS = [
  { name: 'LEVEL 1: GUIDED TRAINING', minScore: 0, gustStrength: 0.08, dustRate: 0.002 },
  { name: 'LEVEL 2: MULTI-NODE CHALLENGE', minScore: 500, gustStrength: 0.35, dustRate: 0.014 },
  { name: 'LEVEL 3: STEEP SWITCHBACKS', minScore: 1500, gustStrength: 0.50, dustRate: 0.022 },
  { name: 'LEVEL 4: PLASTER EMERGENCY', minScore: 3000, gustStrength: 0.68, dustRate: 0.032 },
  { name: 'LEVEL 5: ULTIMATE CHALLENGE', minScore: 5000, gustStrength: 0.82, dustRate: 0.042 },
];

const MAX_TILT_RAD = (38 * Math.PI) / 180; // 38 degrees tipping point

let state = {
  running: false,
  score: 0,
  bestScore: parseInt(localStorage.getItem('fresco_best') || '0', 10),
  elapsed: 0,
  tierIndex: 0,

  // Scaffold / Inclinometer physics
  beamAngle: 0,
  beamVel: 0,

  // Crystal physics (angle relative to vertical, and lateral slide)
  crystalAngle: 0,
  crystalVel: 0,
  crystalOffset: 0, // lateral offset along beam (-1 to 1)
  crystalOffsetVel: 0,

  // Controls
  leftPressed: false,
  rightPressed: false,
  pointerDown: false,
  pointerX: 0,

  // Gyro Stabilizer
  gyroCooldown: 0,
  gyroMaxCooldown: 6.0,
  gyroActiveTimer: 0,

  // Cosmic Gusts
  gustForce: 0,
  gustTimer: 3.0,
  gustDuration: 0,

  // Switchback Path Progress
  switchbackProgress: 0,
  switchbackLeg: 0,
  switchbackSlope: 1, // +1 ascending right, -1 ascending left

  // Multiple Inclinometer Nodes (Left, Center, Right)
  activeNode: 1, // 0=Left, 1=Center, 2=Right
  nodeAngles: [0, 0, 0],

  // Drying Lime Plaster per scaffold section (0 = wet/easy, 1 = dry/stiff)
  plasterDryness: [0, 0, 0],
  dryingSection: 0,
  dryingSwitchTimer: 7.0,

  // Resting Beam Loads (weight distribution)
  loads: [],
  loadSpawnTimer: 4.5,

  // Particles
  stars: [],
  dusts: [],
  shards: [],
  windLines: [],
};

bestScoreStart.textContent = state.bestScore;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.viewW = w;
  state.viewH = h;
  initStars();
}
window.addEventListener('resize', resize);

function initStars() {
  state.stars = [];
  const count = Math.floor((canvas.width * canvas.height) / 4500);
  for (let i = 0; i < count; i++) {
    state.stars.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: Math.random() * 1.6 + 0.4,
      alpha: Math.random() * 0.8 + 0.2,
      twinkle: Math.random() * 0.02 + 0.005,
    });
  }
}

function resetGame() {
  state.running = true;
  state.score = 0;
  state.elapsed = 0;
  state.tierIndex = 0;

  state.beamAngle = 0;
  state.beamVel = 0;
  state.crystalAngle = (Math.random() - 0.5) * 0.05;
  state.crystalVel = 0;
  state.crystalOffset = 0;
  state.crystalOffsetVel = 0;

  state.gyroCooldown = 0;
  state.gyroActiveTimer = 0;
  state.gustForce = 0;
  state.gustTimer = 3.5;
  state.gustDuration = 0;

  state.dusts = [];
  state.shards = [];
  state.windLines = [];
  state.loads = [];
  state.loadSpawnTimer = 4.0;
  state.activeNode = 1;
  state.nodeAngles = [0, 0, 0];
  state.plasterDryness = [0, 0, 0];
  state.dryingSection = 0;
  state.dryingSwitchTimer = 7.0;
  state.switchbackProgress = 0;
  state.switchbackLeg = 0;
  state.switchbackSlope = 1;

  hud.classList.remove('hidden');
  beamControls.classList.remove('hidden');
  startScreen.classList.add('hidden');
  gameoverScreen.classList.add('hidden');
}

function triggerVictory() {
  state.running = false;
  playTone(523.25, 0.3, 'sine', 0.14);
  playTone(659.25, 0.4, 'sine', 0.14);
  playTone(783.99, 0.6, 'triangle', 0.16);

  if (Math.floor(state.score) > state.bestScore) {
    state.bestScore = Math.floor(state.score);
    localStorage.setItem('fresco_best', state.bestScore);
  }

  document.getElementById('gameover-title').textContent = 'MISSION COMPLETE';
  document.getElementById('gameover-reason').textContent = 'You mastered the Fresco Inclinometer and delivered the Celestial Crystal intact!';
  finalScoreEl.textContent = Math.floor(state.score);
  bestScoreEnd.textContent = state.bestScore;
  finalTimeEl.textContent = `${state.elapsed.toFixed(1)}s`;

  hud.classList.add('hidden');
  beamControls.classList.add('hidden');
  gameoverScreen.classList.remove('hidden');
}

function triggerGameOver() {
  document.getElementById('gameover-title').textContent = 'CRYSTAL SHATTERED';
  document.getElementById('gameover-reason').textContent = 'The payload tipped beyond recovery.';
  state.running = false;
  playTone(180, 0.5, 'sawtooth', 0.15);
  playTone(110, 0.7, 'triangle', 0.15);

  // Spawn shatter shards
  const cx = canvas.width / 2;
  const cy = canvas.height * 0.62;
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 220 + 60;
    state.shards.push({
      x: cx + Math.sin(state.beamAngle) * 40,
      y: cy - 60,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 80,
      size: Math.random() * 10 + 4,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 8,
      alpha: 1,
    });
  }

  if (Math.floor(state.score) > state.bestScore) {
    state.bestScore = Math.floor(state.score);
    localStorage.setItem('fresco_best', state.bestScore);
  }

  finalScoreEl.textContent = Math.floor(state.score);
  bestScoreEnd.textContent = state.bestScore;
  finalTimeEl.textContent = `${state.elapsed.toFixed(1)}s`;

  setTimeout(() => {
    hud.classList.add('hidden');
    beamControls.classList.add('hidden');
    gameoverScreen.classList.remove('hidden');
  }, 900);
}

// Input Handling
window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.leftPressed = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') state.rightPressed = true;
  if (e.code === 'Space' && state.running) {
    e.preventDefault();
    activateGyro();
  }
  if (e.code === 'Digit1') state.activeNode = 0;
  if (e.code === 'Digit2') state.activeNode = 1;
  if (e.code === 'Digit3') state.activeNode = 2;
  if (e.code === 'KeyQ') state.activeNode = (state.activeNode + 2) % 3;
  if (e.code === 'KeyE') state.activeNode = (state.activeNode + 1) % 3;
  if (e.code === 'KeyM') {
    toggleMute();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.leftPressed = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') state.rightPressed = false;
});

canvas.addEventListener('pointerdown', (e) => {
  if (!state.running) return;
  state.pointerDown = true;
  state.pointerX = e.clientX;
});

window.addEventListener('pointermove', (e) => {
  if (state.pointerDown) {
    state.pointerX = e.clientX;
  }
});

window.addEventListener('pointerup', () => {
  state.pointerDown = false;
  state.leftPressed = false;
  state.rightPressed = false;
});

canvas.addEventListener('wheel', (e) => {
  if (!state.running) return;
  e.preventDefault();
  const step = e.deltaY > 0 ? 0.035 : -0.035;
  state.beamAngle = Math.max(-0.55, Math.min(0.55, state.beamAngle + step));
  state.beamVel *= 0.6;
}, { passive: false });

function bindBeamButton(btn, side) {
  btn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (side === 'left') state.leftPressed = true;
    else state.rightPressed = true;
  });
  btn.addEventListener('pointerleave', () => {
    if (side === 'left') state.leftPressed = false;
    else state.rightPressed = false;
  });
}
bindBeamButton(btnLeft, 'left');
bindBeamButton(btnRight, 'right');

function activateGyro() {
  if (state.gyroCooldown <= 0) {
    state.gyroActiveTimer = 0.85;
    state.gyroCooldown = state.gyroMaxCooldown;
    playTone(523.25, 0.25, 'sine', 0.12);
    playTone(783.99, 0.35, 'triangle', 0.08);
  }
}

function toggleMute() {
  isMuted = !isMuted;
  muteBtn.textContent = isMuted ? '🔇' : '🔊';
}

muteBtn.addEventListener('click', toggleMute);
startBtn.addEventListener('click', () => {
  initAudio();
  resetGame();
});
restartBtn.addEventListener('click', () => {
  initAudio();
  resetGame();
});
menuBtn.addEventListener('click', () => {
  state.running = false;
  hud.classList.add('hidden');
  beamControls.classList.add('hidden');
  gameoverScreen.classList.add('hidden');
  bestScoreStart.textContent = state.bestScore;
  startScreen.classList.remove('hidden');
});

// Physics & Update
let lastTime = performance.now();

function update(dt) {
  // Update stars
  for (const s of state.stars) {
    s.alpha += s.twinkle;
    if (s.alpha > 1 || s.alpha < 0.2) s.twinkle *= -1;
  }

  // Update shatter shards even after game over
  for (let i = state.shards.length - 1; i >= 0; i--) {
    const sh = state.shards[i];
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    sh.vy += 260 * dt;
    sh.rot += sh.vrot * dt;
    sh.alpha -= 0.6 * dt;
    if (sh.alpha <= 0) state.shards.splice(i, 1);
  }

  if (!state.running) return;

  state.elapsed += dt;

  // Tier progression
  for (let i = TIERS.length - 1; i >= 0; i--) {
    if (state.score >= TIERS[i].minScore) {
      if (state.tierIndex !== i) {
        state.tierIndex = i;
        playTone(659.25, 0.3, 'sine', 0.1);
      }
      break;
    }
  }
  const tier = TIERS[state.tierIndex];

  // Drying Lime Plaster Challenge (paused in Level 1 Guided Training)
  if (state.tierIndex === 0) {
    state.plasterDryness = [0, 0, 0];
  } else {
    state.dryingSwitchTimer -= dt;
    if (state.dryingSwitchTimer <= 0) {
      state.dryingSection = (state.dryingSection + 1) % 3;
      const baseTime = Math.max(3.2, 7.5 - state.tierIndex * 1.1);
      state.dryingSwitchTimer = baseTime + Math.random() * 1.2;
    }
    for (let i = 0; i < 3; i++) {
      if (i === state.dryingSection) {
        const dryRate = state.tierIndex >= 3 ? 0.22 : 0.09 + state.tierIndex * 0.02;
        state.plasterDryness[i] = Math.min(1, state.plasterDryness[i] + dryRate * dt);
      } else {
        state.plasterDryness[i] = Math.max(0, state.plasterDryness[i] - 0.04 * dt);
      }
    }
  }
  if (state.gyroActiveTimer > 0) {
    // Gyro mist refreshes plaster slightly
    state.plasterDryness[state.activeNode] = Math.max(0, state.plasterDryness[state.activeNode] - 0.35 * dt);
  }

  // Player Torque on Beam & Active Inclinometer Node (Keyboard + Mouse/Pointer)
  const activeDry = state.plasterDryness[state.activeNode];
  const drynessPenalty = activeDry >= 0.98 ? 0.12 : 1 - activeDry * 0.6;
  const torque = 2.6 * drynessPenalty;
  let inputDir = 0;
  if (state.leftPressed) inputDir -= 1;
  if (state.rightPressed) inputDir += 1;
  if (inputDir !== 0) {
    state.beamVel += inputDir * torque * dt;
    state.nodeAngles[state.activeNode] = Math.max(
      -0.25,
      Math.min(0.25, state.nodeAngles[state.activeNode] + inputDir * 0.45 * dt)
    );
  }
  if (state.pointerDown) {
    const normX = (state.pointerX - canvas.width / 2) / (canvas.width * 0.35);
    const clamped = Math.max(-1, Math.min(1, normX));
    state.beamVel += clamped * torque * 1.15 * dt;
  }

  // Softly couple neighboring nodes together across the structure
  state.nodeAngles[0] *= Math.pow(0.85, dt);
  state.nodeAngles[1] *= Math.pow(0.85, dt);
  state.nodeAngles[2] *= Math.pow(0.85, dt);
  const nodeDiff = state.nodeAngles[2] - state.nodeAngles[0];
  state.beamVel += nodeDiff * 0.55 * dt;

  // Beam damping & spring return
  state.beamVel *= Math.pow(0.18, dt);
  state.beamAngle += state.beamVel * dt;
  state.beamAngle = Math.max(-0.55, Math.min(0.55, state.beamAngle));

  // Gyro Stabilizer
  if (state.gyroCooldown > 0) {
    state.gyroCooldown = Math.max(0, state.gyroCooldown - dt);
  }
  if (state.gyroActiveTimer > 0) {
    state.gyroActiveTimer -= dt;
    state.crystalVel *= Math.pow(0.02, dt);
    state.crystalAngle *= Math.pow(0.15, dt);
    state.crystalOffsetVel *= Math.pow(0.05, dt);
    state.crystalOffset *= Math.pow(0.2, dt);
  }

  // Cosmic Gusts
  state.gustTimer -= dt;
  if (state.gustTimer <= 0) {
    state.gustDuration = 1.8 + Math.random() * 1.4;
    state.gustForce = (Math.random() > 0.5 ? 1 : -1) * tier.gustStrength;
    state.gustTimer = 4.5 + Math.random() * 3.5;
    playTone(220, 0.4, 'sine', 0.04);
  }

  let activeGust = 0;
  if (state.gustDuration > 0) {
    state.gustDuration -= dt;
    activeGust = state.gustForce;
    if (Math.random() < 0.45) {
      state.windLines.push({
        x: activeGust > 0 ? -40 : canvas.width + 40,
        y: canvas.height * (0.25 + Math.random() * 0.5),
        vx: activeGust * 900,
        len: 40 + Math.random() * 60,
        alpha: 0.5,
      });
    }
  }

  for (let i = state.windLines.length - 1; i >= 0; i--) {
    const w = state.windLines[i];
    w.x += w.vx * dt;
    w.alpha -= 0.5 * dt;
    if (w.alpha <= 0) state.windLines.splice(i, 1);
  }

  // Stardust Drops
  if (Math.random() < tier.dustRate) {
    state.dusts.push({
      x: canvas.width / 2 + (Math.random() - 0.5) * 260,
      y: -20,
      vy: 140 + Math.random() * 100,
      r: 4 + Math.random() * 4,
    });
  }

  const beamY = canvas.height * 0.65;
  for (let i = state.dusts.length - 1; i >= 0; i--) {
    const d = state.dusts[i];
    d.y += d.vy * dt;
    const dx = d.x - canvas.width / 2;
    if (d.y >= beamY - 12 && d.y <= beamY + 20 && Math.abs(dx) < 160) {
      // Nudge crystal based on where stardust hits
      const impact = (dx / 160) * 0.45;
      state.crystalVel += impact;
      playTone(880, 0.08, 'sine', 0.05);
      state.dusts.splice(i, 1);
    } else if (d.y > canvas.height + 20) {
      state.dusts.splice(i, 1);
    }
  }

  // Load Management: Spawn & simulate weighted loads on the beam
  state.loadSpawnTimer -= dt;
  if (state.loadSpawnTimer <= 0 && state.loads.length < 4) {
    const loadTypes = [
      { label: '1kg', weight: 0.45, size: 10, color: '#f3e5ab' }, // Light Gold
      { label: '2kg', weight: 0.85, size: 13, color: '#adb5bd' }, // Medium Marble
      { label: '3kg', weight: 1.35, size: 16, color: '#cd7f32' }, // Heavy Bronze
    ];
    const type =
      state.tierIndex >= 2
        ? loadTypes[Math.random() < 0.35 ? 1 : 2] // Heavier loads in Level 3+
        : loadTypes[Math.floor(Math.random() * loadTypes.length)];
    const offset = (Math.random() > 0.5 ? 1 : -1) * (0.28 + Math.random() * 0.45);
    state.loads.push({
      ...type,
      offset,
      vel: 0,
    });
    state.loadSpawnTimer = Math.max(3.2, 6.0 - state.tierIndex * 0.6);
    playTone(320, 0.14, 'triangle', 0.05);
  }

  let loadTorque = 0;
  for (let i = state.loads.length - 1; i >= 0; i--) {
    const l = state.loads[i];
    // Slide slightly according to beam angle
    l.vel += Math.sin(state.beamAngle) * (1.2 / l.weight) * dt;
    l.vel *= Math.pow(0.25, dt);
    l.offset += l.vel * dt;
    loadTorque += l.offset * l.weight * 0.65;
    if (Math.abs(l.offset) > 0.96) {
      // Load slid off the beam
      state.loads.splice(i, 1);
      playTone(190, 0.12, 'sine', 0.04);
    }
  }
  state.beamVel += loadTorque * dt;

  // Switchback Navigation & Slope Bias
  const switchbackSpeed = 0.08 + state.tierIndex * 0.025;
  state.switchbackProgress += switchbackSpeed * dt;
  const newLeg = Math.floor(state.switchbackProgress);
  if (newLeg !== state.switchbackLeg) {
    state.switchbackLeg = newLeg;
    state.switchbackSlope = newLeg % 2 === 0 ? 1 : -1;
    playTone(440, 0.16, 'triangle', 0.06);
  }
  const slopeBias = state.switchbackSlope * (0.14 + state.tierIndex * 0.04);

  // Crystal Inverted Pendulum + Beam Coupling Physics
  const gravityPull = 2.1 * Math.sin(state.crystalAngle);
  const beamCoupling = -3.4 * Math.sin(state.beamAngle);
  const offsetTorque = state.crystalOffset * 1.1;

  state.crystalVel += (gravityPull + beamCoupling + activeGust + offsetTorque + slopeBias) * dt;
  state.crystalVel *= Math.pow(0.65, dt); // subtle air/brass damping
  state.crystalAngle += state.crystalVel * dt;

  // Lateral slide on cradle
  state.crystalOffsetVel += Math.sin(state.beamAngle) * 1.6 * dt;
  state.crystalOffsetVel *= Math.pow(0.15, dt);
  state.crystalOffset += state.crystalOffsetVel * dt;
  state.crystalOffset = Math.max(-0.85, Math.min(0.85, state.crystalOffset));

  // Score calculation
  const tiltRatio = Math.abs(state.crystalAngle) / MAX_TILT_RAD;
  const mult = tiltRatio < 0.25 ? 2.0 : tiltRatio < 0.55 ? 1.5 : 1.0;
  state.score += 25 * mult * dt;

  // Update HUD
  const deg = ((state.crystalAngle * 180) / Math.PI).toFixed(1);
  tiltDisplay.textContent = `${deg}°`;
  const beamDeg = ((state.beamAngle * 180) / Math.PI).toFixed(1);
  beamAngleDisplay.textContent = `BEAM: ${beamDeg}°`;
  progressBar.style.width = `${Math.min(100, (state.score / 7500) * 100)}%`;
  const pct = Math.min(100, tiltRatio * 100);
  tiltBar.style.width = `${pct}%`;
  tiltBar.style.backgroundColor =
    tiltRatio > 0.72 ? '#e63946' : tiltRatio > 0.45 ? '#f4a261' : '#52b788';
  if (tiltRatio > 0.72) {
    balanceStatus.textContent = 'UNSTABLE!';
    balanceStatus.className = 'status-badge unstable';
  } else if (tiltRatio > 0.45) {
    balanceStatus.textContent = 'CAUTION';
    balanceStatus.className = 'status-badge caution';
  } else {
    balanceStatus.textContent = 'STABLE';
    balanceStatus.className = 'status-badge stable';
  }

  tierDisplay.textContent = tier.name;
  scoreDisplay.textContent = Math.floor(state.score);
  multDisplay.textContent = `×${mult.toFixed(1)}`;
  const sectionNames = ['LEFT', 'CENTER', 'RIGHT'];
  if (state.tierIndex === 0) {
    plasterTimerEl.textContent = 'TRAINING MODE — NO TIME PRESSURE';
    plasterTimerEl.classList.remove('urgent');
  } else {
    plasterTimerEl.textContent = `PLASTER [${sectionNames[state.dryingSection]}]: ${Math.max(0, state.dryingSwitchTimer).toFixed(1)}s`;
    plasterTimerEl.classList.toggle('urgent', state.dryingSwitchTimer < 2.2);
  }
  gyroBar.style.width = `${((state.gyroMaxCooldown - state.gyroCooldown) / state.gyroMaxCooldown) * 100}%`;

  // Check Final Mission Victory (Level 5 completed at 7500 points)
  if (state.score >= 7500) {
    triggerVictory();
    return;
  }

  // Check Tip-Over
  if (Math.abs(state.crystalAngle) >= MAX_TILT_RAD) {
    triggerGameOver();
  }
}

// Rendering
function drawNebulaAndCosmos(w, h, t) {
  // Deep Space Gradient
  const grad = ctx.createRadialGradient(w / 2, h * 0.25, 30, w / 2, h * 0.55, Math.max(w, h) * 0.85);
  grad.addColorStop(0, '#1b2a4a');
  grad.addColorStop(0.45, '#0d1526');
  grad.addColorStop(1, '#04070e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Volumetric Nebula Clouds
  const nebulae = [
    { x: w * 0.28 + Math.sin(t * 0.12) * 20, y: h * 0.3, r: w * 0.32, color: 'rgba(158, 71, 54, 0.10)' },
    { x: w * 0.72 + Math.cos(t * 0.1) * 25, y: h * 0.38, r: w * 0.36, color: 'rgba(76, 201, 240, 0.08)' },
    { x: w * 0.5, y: h * 0.18, r: w * 0.25, color: 'rgba(212, 175, 55, 0.07)' },
  ];
  for (const n of nebulae) {
    const nGrad = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
    nGrad.addColorStop(0, n.color);
    nGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // Stars
  for (const s of state.stars) {
    ctx.fillStyle = `rgba(243, 229, 171, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRenaissanceArchitecture(w, h, t) {
  const cx = w / 2;
  const domeRadius = Math.min(w, h) * 0.62;
  const domeCenterY = h * 0.78;

  ctx.save();

  // Flanking Ancient Stone Columns
  const colWidth = 38;
  const colPositions = [w * 0.09, w * 0.91 - colWidth];
  for (const colX of colPositions) {
    const colGrad = ctx.createLinearGradient(colX, 0, colX + colWidth, 0);
    colGrad.addColorStop(0, 'rgba(42, 36, 30, 0.7)');
    colGrad.addColorStop(0.5, 'rgba(92, 78, 62, 0.65)');
    colGrad.addColorStop(1, 'rgba(30, 26, 22, 0.75)');
    ctx.fillStyle = colGrad;
    ctx.fillRect(colX, h * 0.18, colWidth, h * 0.82);

    // Column Fluting
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.18)';
    ctx.lineWidth = 1;
    for (let f = 1; f <= 3; f++) {
      const fx = colX + (colWidth / 4) * f;
      ctx.beginPath();
      ctx.moveTo(fx, h * 0.2);
      ctx.lineTo(fx, h);
      ctx.stroke();
    }

    // Corinthian Capital
    ctx.fillStyle = 'rgba(212, 175, 55, 0.35)';
    ctx.fillRect(colX - 6, h * 0.17, colWidth + 12, 14);
  }

  // Plaster Mosaic Band along the Dome Drum
  ctx.strokeStyle = 'rgba(158, 71, 54, 0.35)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(cx, domeCenterY, domeRadius * 0.92, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  // Geometric Mosaic Tiles
  const tileCount = 24;
  for (let i = 0; i <= tileCount; i++) {
    const ang = Math.PI * 1.08 + (Math.PI * 0.84 * i) / tileCount;
    const tx = cx + Math.cos(ang) * (domeRadius * 0.92);
    const ty = domeCenterY + Math.sin(ang) * (domeRadius * 0.92);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(212, 175, 55, 0.45)' : 'rgba(245, 235, 214, 0.3)';
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer Dome Arch & Ribs
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, domeCenterY, domeRadius, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, domeCenterY, domeRadius * 0.82, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();

  // Oculus & Volumetric Celestial Light Beam
  const oculusY = h * 0.12;
  const beamGrad = ctx.createLinearGradient(cx, oculusY, cx, h * 0.75);
  beamGrad.addColorStop(0, 'rgba(243, 229, 171, 0.14)');
  beamGrad.addColorStop(0.6, 'rgba(76, 201, 240, 0.04)');
  beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 85, oculusY);
  ctx.lineTo(cx + 85, oculusY);
  ctx.lineTo(cx + 240, h * 0.78);
  ctx.lineTo(cx - 240, h * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, oculusY, 90, 22, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Floating Background Scaffold Platforms
  const platforms = [
    { x: w * 0.19, y: h * 0.44 + Math.sin(t * 1.1) * 7, pw: 95 },
    { x: w * 0.81, y: h * 0.40 + Math.cos(t * 0.9) * 8, pw: 105 },
    { x: w * 0.24, y: h * 0.76 + Math.cos(t * 1.3) * 5, pw: 75 },
    { x: w * 0.76, y: h * 0.74 + Math.sin(t * 1.2) * 6, pw: 80 },
  ];

  for (const p of platforms) {
    // Support chains
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - p.pw * 0.38, p.y);
    ctx.lineTo(p.x - p.pw * 0.38, p.y - 120);
    ctx.moveTo(p.x + p.pw * 0.38, p.y);
    ctx.lineTo(p.x + p.pw * 0.38, p.y - 120);
    ctx.stroke();

    // Platform deck
    ctx.fillStyle = 'rgba(82, 50, 32, 0.75)';
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(p.x - p.pw / 2, p.y, p.pw, 10, 3);
    ctx.fill();
    ctx.stroke();

    // Small glowing lantern on platform
    ctx.fillStyle = 'rgba(243, 229, 171, 0.8)';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawSwitchbackPaths(w, h) {
  const cx = w / 2;
  const span = Math.min(w * 0.36, 260);
  const baseY = h * 0.84;
  const stepY = 85;
  const legs = 4;

  ctx.save();
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const activeLeg = state.switchbackLeg % legs;
  const legFrac = state.switchbackProgress - Math.floor(state.switchbackProgress);

  for (let i = 0; i < legs; i++) {
    const startX = i % 2 === 0 ? cx - span : cx + span;
    const endX = i % 2 === 0 ? cx + span : cx - span;
    const y1 = baseY - i * stepY;
    const y2 = y1 - stepY;
    const isActive = i === activeLeg;

    ctx.strokeStyle = isActive ? 'rgba(212, 175, 55, 0.65)' : 'rgba(158, 71, 54, 0.25)';
    ctx.setLineDash(isActive ? [] : [8, 8]);
    ctx.beginPath();
    ctx.moveTo(startX, y1);
    ctx.lineTo(endX, y2);
    ctx.stroke();

    // Hairpin turn marker
    ctx.setLineDash([]);
    ctx.fillStyle = isActive ? '#f3e5ab' : 'rgba(212, 175, 55, 0.35)';
    ctx.beginPath();
    ctx.arc(endX, y2, isActive ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Travelling brass carriage marker on active switchback leg
    if (isActive) {
      const px = startX + (endX - startX) * legFrac;
      const py = y1 + (y2 - y1) * legFrac;
      ctx.fillStyle = '#4cc9f0';
      ctx.shadowColor = '#4cc9f0';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  ctx.restore();
}

function drawBackground() {
  const w = canvas.width;
  const h = canvas.height;
  const t = performance.now() / 1000;

  drawNebulaAndCosmos(w, h, t);
  drawRenaissanceArchitecture(w, h, t);
  drawSwitchbackPaths(w, h);
}

function drawScaffoldAndCrystal() {
  const cx = canvas.width / 2;
  const cy = canvas.height * 0.65;
  const beamLen = state.tierIndex >= 4 ? 215 : state.tierIndex >= 3 ? 230 : state.tierIndex >= 2 ? 245 : 300;

  // Suspension Ropes from Dome
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.4)';
  ctx.lineWidth = 2;
  const leftEndX = cx - Math.cos(state.beamAngle) * (beamLen * 0.45);
  const leftEndY = cy - Math.sin(state.beamAngle) * (beamLen * 0.45);
  const rightEndX = cx + Math.cos(state.beamAngle) * (beamLen * 0.45);
  const rightEndY = cy + Math.sin(state.beamAngle) * (beamLen * 0.45);

  ctx.beginPath();
  ctx.moveTo(cx - 120, canvas.height * 0.12);
  ctx.lineTo(leftEndX, leftEndY);
  ctx.moveTo(cx + 120, canvas.height * 0.12);
  ctx.lineTo(rightEndX, rightEndY);
  ctx.stroke();
  ctx.restore();

  // Inclinometer Beam
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.beamAngle);

  // Plaster-Mosaic Inclinometer Beam
  const plankGrad = ctx.createLinearGradient(0, -10, 0, 14);
  plankGrad.addColorStop(0, '#d4af37');
  plankGrad.addColorStop(0.25, '#8c5338');
  plankGrad.addColorStop(0.75, '#59331f');
  plankGrad.addColorStop(1, '#3d2214');
  ctx.fillStyle = plankGrad;
  ctx.strokeStyle = '#f3e5ab';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-beamLen / 2, -10, beamLen, 20, 6);
  ctx.fill();
  ctx.stroke();

  // Plaster Mosaic Inlay Tiles along the beam
  for (let mx = -beamLen / 2 + 18; mx <= beamLen / 2 - 18; mx += 22) {
    const isCenter = Math.abs(mx) < 28;
    ctx.fillStyle = isCenter ? 'rgba(82, 183, 136, 0.85)' : (Math.abs(mx) % 44 < 22 ? 'rgba(245, 235, 214, 0.7)' : 'rgba(158, 71, 54, 0.8)');
    ctx.beginPath();
    ctx.moveTo(mx, -6);
    ctx.lineTo(mx + 6, 0);
    ctx.lineTo(mx, 6);
    ctx.lineTo(mx - 6, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Inclinometer Protractor Arc & Degree Ticks under beam
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 10, 50, 0, Math.PI);
  ctx.stroke();

  for (let d = -3; d <= 3; d++) {
    const ang = Math.PI / 2 + d * 0.25;
    const r1 = d === 0 ? 38 : 43;
    const r2 = 50;
    ctx.strokeStyle = d === 0 ? '#52b788' : 'rgba(243, 229, 171, 0.65)';
    ctx.lineWidth = d === 0 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r1, 10 + Math.sin(ang) * r1);
    ctx.lineTo(Math.cos(ang) * r2, 10 + Math.sin(ang) * r2);
    ctx.stroke();
  }

  // Gravity Plumb-Bob Pointer (stays vertical in world space)
  ctx.save();
  ctx.translate(0, 10);
  ctx.rotate(-state.beamAngle);
  ctx.strokeStyle = '#f3e5ab';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 44);
  ctx.stroke();
  ctx.fillStyle = '#d4af37';
  ctx.beginPath();
  ctx.arc(0, 44, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Brass End-Stop Bumpers on the Beam
  ctx.fillStyle = '#d4af37';
  ctx.strokeStyle = '#f3e5ab';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-beamLen / 2 - 4, -22, 10, 24, 3);
  ctx.roundRect(beamLen / 2 - 6, -22, 10, 24, 3);
  ctx.fill();
  ctx.stroke();

  // Connected Inclinometer Nodes (Left [1], Center [2], Right [3]) with Drying Lime Plaster
  const nodeXs = [-beamLen * 0.32, 0, beamLen * 0.32];
  for (let i = 0; i < 3; i++) {
    const nx = nodeXs[i];
    const isActive = i === state.activeNode;
    const ny = state.nodeAngles[i] * 26;
    const dry = state.plasterDryness[i];

    // Drying plaster crust overlay on beam section
    if (dry > 0.05) {
      ctx.fillStyle = `rgba(235, 228, 214, ${dry * 0.72})`;
      ctx.beginPath();
      ctx.roundRect(nx - 38, -10, 76, 20, 4);
      ctx.fill();
    }

    // Linkage bar
    if (i < 2) {
      const nextNy = state.nodeAngles[i + 1] * 26;
      ctx.strokeStyle = 'rgba(243, 229, 171, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nx, 16 + ny);
      ctx.lineTo(nodeXs[i + 1], 16 + nextNy);
      ctx.stroke();
    }
    ctx.fillStyle = dry >= 0.98 ? '#ff4d6d' : isActive ? '#4cc9f0' : '#d4af37';
    ctx.strokeStyle = isActive ? '#ffffff' : '#3d2214';
    ctx.lineWidth = isActive ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(nx, 16 + ny, isActive ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Weighted Loads resting on the beam
  for (const l of state.loads) {
    const lx = l.offset * (beamLen * 0.44);
    ctx.fillStyle = l.color;
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(lx - l.size / 2, -10 - l.size, l.size, l.size, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.label, lx, -10 - l.size / 2);
  }

  // Crystal Cradle & Crystal
  const crystalX = state.crystalOffset * 110;
  ctx.translate(crystalX, -10);
  ctx.rotate(state.crystalAngle);

  // Gyro Aura if active
  if (state.gyroActiveTimer > 0) {
    ctx.strokeStyle = `rgba(76, 201, 240, ${state.gyroActiveTimer})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -45, 55, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crystal Glow based on tilt danger
  const tiltRatio = Math.abs(state.crystalAngle) / MAX_TILT_RAD;
  const crystalColor =
    tiltRatio > 0.72 ? '#ff4d6d' : tiltRatio > 0.45 ? '#ffb703' : '#4cc9f0';

  ctx.shadowColor = crystalColor;
  ctx.shadowBlur = 22;

  // Faceted Crystal Shape
  ctx.fillStyle = crystalColor;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -92); // top tip
  ctx.lineTo(24, -52);
  ctx.lineTo(16, -6);
  ctx.lineTo(-16, -6);
  ctx.lineTo(-24, -52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner facet highlight
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, -92);
  ctx.lineTo(8, -50);
  ctx.lineTo(0, -6);
  ctx.lineTo(-10, -50);
  ctx.closePath();
  ctx.fill();

  // Fragility Crack Lines when nearing tipping point
  if (tiltRatio > 0.55) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -70);
    ctx.lineTo(6, -54);
    ctx.lineTo(-2, -38);
    if (tiltRatio > 0.75) {
      ctx.moveTo(6, -54);
      ctx.lineTo(14, -46);
      ctx.moveTo(-2, -38);
      ctx.lineTo(-11, -26);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticles() {
  // Stardust
  ctx.fillStyle = '#f3e5ab';
  for (const d of state.dusts) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wind Lines
  for (const w of state.windLines) {
    ctx.strokeStyle = `rgba(144, 224, 239, ${w.alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w.x, w.y);
    ctx.lineTo(w.x + w.len, w.y);
    ctx.stroke();
  }

  // Shatter Shards
  for (const sh of state.shards) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(sh.rot);
    ctx.fillStyle = `rgba(255, 77, 109, ${sh.alpha})`;
    ctx.beginPath();
    ctx.moveTo(0, -sh.size);
    ctx.lineTo(sh.size * 0.7, sh.size * 0.6);
    ctx.lineTo(-sh.size * 0.7, sh.size * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  update(dt);
  drawBackground();
  drawScaffoldAndCrystal();
  drawParticles();

  // Level 1, Level 2 & Level 4 Guided Hint Banners
  if (state.running && (state.tierIndex <= 1 || state.tierIndex === 3)) {
    const hints =
      state.tierIndex === 0
        ? [
            'Use A/D, ←/→, or drag to tilt the inclinometer beam',
            'Keep the crystal centered inside the green mosaic zone',
            'Press SPACE anytime for a Gyro Stabilizer pulse',
          ]
        : state.tierIndex === 1
          ? [
              'Press 1 / 2 / 3 (or Q / E) to switch connected nodes',
              'Adjust nodes before their lime plaster dries out!',
            ]
          : [
              'PLASTER EMERGENCY: Reposition to a wet node quickly [1 / 2 / 3]!',
            ];
    const hint = hints[Math.floor(state.elapsed / 4.5) % hints.length];
    ctx.save();
    ctx.font = 'italic 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(243, 229, 171, 0.9)';
    ctx.fillText(hint, canvas.width / 2, canvas.height - 78);
    ctx.restore();
  }

  requestAnimationFrame(loop);
}

resize();
requestAnimationFrame(loop);
