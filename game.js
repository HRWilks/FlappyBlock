// =====================================================================
// Flappy Bird - game.js
// CHECKPOINT 6 (roadmap.md, NICE-TO-HAVE): atmosphere extras.
// Adds: slowly drifting background clouds and basic Chrome-dino-style sound
// (short retro beeps for flap, score, and crash). Builds on checkpoint 5
// (title screen, speed increase, saved best score) and checkpoint 3 (the
// three must-haves from plan.md).
// =====================================================================

// ---------------------------------------------------------------------
// 1. CONFIG: every tuning number lives here (plan.md, section 7).
//    Change these while playtesting. Speeds are in pixels per second.
// ---------------------------------------------------------------------
const CONFIG = {
  // Canvas size must match the width/height in index.html
  canvasWidth: 400,
  canvasHeight: 600,

  // Bird
  birdSize: 34,
  birdX: 100,              // fixed horizontal position
  gravity: 1400,           // px/s^2, pulls the bird down
  flapStrength: 420,       // px/s, instant upward speed on a flap
  maxFallSpeed: 600,       // px/s, terminal velocity
  hitboxShrink: 2,         // px trimmed from each side of the bird's collision box
                           // (a little forgiveness so near-misses don't feel unfair)
  tiltUpDeg: 25,           // nose-up angle right after a flap
  tiltDownDeg: 20,         // nose-down angle at full fall speed (kept small so it doesn't look like tumbling)

  // World
  groundHeight: 80,        // height of the ground strip at the bottom

  // Pipes
  pipeWidth: 60,
  pipeGap: 150,            // vertical opening between the top and bottom pipe
  pipeSpeed: 150,          // px/s, STARTING speed of the pipes (they speed up as the score rises)
  pipeSpacing: 220,        // px between the left edges of neighboring pipe pairs
  gapMargin: 100,          // the gap's center stays at least this far from the top and the ground
  pipeCapHeight: 24,       // height of the darker band at the end of each pipe
  pipeOverscan: 20,        // px the pipes extend past the top of the screen and into the ground,
                           // so the outline at their far ends is never visible

  // Game flow
  restartDelay: 0.5,       // seconds after a crash before a flap restarts the game
  speedIncreasePerPoint: 4, // px/s added to the pipe speed for each point scored
  maxPipeSpeed: 260,       // px/s, the pipes never go faster than this
  storageKey: "flappyBirdBestScore", // name used to save the best score in the browser

  colorStorageKey: "flappyBirdColor", // name used to save the chosen bird color
  // Color swatches on the title screen
  swatchSize: 36,
  swatchGap: 14,
  swatchY: 340,

  // Clouds (nice-to-have): slow-drifting rectangles behind everything
  cloudCount: 5,
  cloudSpeed: 20,          // px/s base speed, much slower than the pipes
  cloudColor: "rgba(255, 255, 255, 0.8)",
  cloudShadeColor: "rgba(190, 232, 240, 0.9)",   // light blue underside

  // Sound (nice-to-have): short retro beeps
  soundEnabled: true,      // starting state; press M on a keyboard to mute/unmute
  soundVolume: 0.12,       // master volume from 0 to 1 (kept low: square waves are loud)
  readyBobAmount: 6,       // px the bird floats up and down while waiting to start
  readyBobSpeed: 4,        // how fast it floats (radians per second)

  // Colors (plan.md, section 4). Green always means danger: pipes and ground.
  skyColor: "#4ec0ca",
  birdColor: "#f7d51d",
  birdOutlineColor: "#7a5c00",
  pipeColor: "#73bf2e",
  pipeDarkColor: "#4a8a1c",
  groundColor: "#5cb82f",
  groundTopColor: "#8fe04f",
  groundLineColor: "#3f7a17",
  textColor: "#ffffff",
  textOutlineColor: "#222222",
  overlayColor: "rgba(0, 0, 0, 0.45)",

  // Safety: the biggest time step we allow, so switching tabs can't cause a jump
  maxDeltaTime: 0.05       // seconds
};

const BIRD_COLORS = [
  { fill: "#f7d51d", outline: "#7a5c00" },   // yellow (the original)
  { fill: "#f7a71d", outline: "#7a4900" },
  { fill: "#e8453c", outline: "#7a1510" },   // red
  { fill: "#ff7eb6", outline: "#8a2f5c" },   // pink
  { fill: "#a46be0", outline: "#4b2a7a" },   // purple
  { fill: "#2f6fdb", outline: "#153a7a" }    // blue
];

// ---------------------------------------------------------------------
// 2. SETUP: grab the canvas and its drawing context
// ---------------------------------------------------------------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---------------------------------------------------------------------
// 2b. SAVED BEST SCORE: remembered between sessions using the browser's
//     localStorage. Both functions are wrapped in try/catch because storage can
//     be blocked (for example in some private browsing modes); if it is, the
//     game still works, it just can't remember the best score.
// ---------------------------------------------------------------------
function loadBestScore() {
  try {
    const saved = parseInt(localStorage.getItem(CONFIG.storageKey), 10);
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch (e) {
    return 0;
  }
}

function saveBestScore(value) {
  try {
    localStorage.setItem(CONFIG.storageKey, String(value));
  } catch (e) {
    // Storage unavailable: ignore, the game keeps working
  }
}

function loadBirdColor() {
  try {
    const saved = parseInt(localStorage.getItem(CONFIG.colorStorageKey), 10);
    return saved >= 0 && saved < BIRD_COLORS.length ? saved : 0;
  } catch (e) {
    return 0;
  }
}

function setBirdColor(index) {
  birdColorIndex = index;
  try {
    localStorage.setItem(CONFIG.colorStorageKey, String(index));
  } catch (e) {
    // Storage unavailable: the color still changes, it just won't be remembered
  }
}

// ---------------------------------------------------------------------
// 2c. SOUND: short retro beeps made in code with the Web Audio API, in the
//     style of the Chrome dino game. No audio files are needed.
//     Browsers only allow sound after a user action, so the audio system is
//     started by the first key press or tap (see ensureAudio). If audio isn't
//     available at all, every function here quietly does nothing.
// ---------------------------------------------------------------------
let audioCtx = null;
let soundEnabled = CONFIG.soundEnabled;

function ensureAudio() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        return;
      }
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  } catch (e) {
    // Audio unavailable: the game works fine without it
  }
}

// Plays one beep. The pitch can slide from startFreq to endFreq over the duration.
// "delay" starts the beep a little later, so two beeps can play one after another.
function playTone(startFreq, endFreq, duration, waveType, volume, delay) {
  if (!soundEnabled || !audioCtx) {
    return;
  }
  try {
    const start = audioCtx.currentTime + (delay || 0);
    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    oscillator.type = waveType;
    oscillator.frequency.setValueAtTime(startFreq, start);
    if (endFreq !== startFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    }

    // Fade the volume out quickly so the beep doesn't end with a click
    const peak = CONFIG.soundVolume * volume;
    gain.gain.setValueAtTime(peak, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  } catch (e) {
    // Ignore audio errors so they can never break the game
  }
}

function playFlapSound() {
  playTone(420, 760, 0.09, "square", 1);                 // quick rising blip
}

function playScoreSound() {
  playTone(880, 880, 0.07, "square", 0.8, 0);             // two quick notes
  playTone(1320, 1320, 0.1, "square", 0.8, 0.07);
}

function playCrashSound() {
  playTone(300, 60, 0.35, "square", 1.2);                 // low falling buzz
}

// ---------------------------------------------------------------------
// 3. STATE: everything that changes while the game runs
// ---------------------------------------------------------------------
// The game is always in one of three states (plan.md, section 8):
//   "title"    - title screen; the bird floats and waits, and the first flap begins the game
//   "playing"  - physics, pipes, scoring, and collisions are active
//   "gameover" - the world is frozen and the results are shown
let gameState = "title";

const bird = {
  x: CONFIG.birdX,
  y: 0,           // set properly in resetGame()
  velocityY: 0    // positive = moving down, negative = moving up
};

// Each pipe pair is { x, gapTop, scored }:
//   x      = left edge of the pair
//   gapTop = y position of the top of the opening (the bottom is gapTop + pipeGap)
//   scored = true once the bird has passed it, so each pair only scores once
let pipes = [];
let score = 0;
let bestScore = loadBestScore();   // best score, saved between sessions

let birdColorIndex = loadBirdColor();   // which BIRD_COLORS entry is selected

let readyTimer = 0;      // drives the floating motion on the title screen
let gameOverTimer = 0;   // seconds since the crash, used for the restart delay

// Background clouds (nice-to-have). Each is { x, y, width, height, speed }.
let clouds = [];

// Where the floor starts (top edge of the ground strip)
const groundY = CONFIG.canvasHeight - CONFIG.groundHeight;

// Where the bird starts, vertically
const birdStartY = CONFIG.canvasHeight / 2 - CONFIG.birdSize / 2;

// Pipes spawn just past the right edge so they never pop in visibly
const spawnX = CONFIG.canvasWidth + CONFIG.pipeWidth;

// ---------------------------------------------------------------------
// 4. PIPES: creating them with a random gap (plan.md, section 7)
// ---------------------------------------------------------------------
function createPipe(x) {
  // The gap's CENTER is fully random between gapMargin from the top and
  // gapMargin from the ground, so a gap never touches the very top or the ground.
  const minCenter = CONFIG.gapMargin;
  const maxCenter = groundY - CONFIG.gapMargin;
  const center = minCenter + Math.random() * (maxCenter - minCenter);

  return {
    x: x,
    gapTop: center - CONFIG.pipeGap / 2,
    scored: false
  };
}

// ---------------------------------------------------------------------
// 4b. CLOUDS: light rectangles that drift slowly to the left behind everything.
//     They are decoration only and never affect gameplay or collisions.
// ---------------------------------------------------------------------
function createCloud(x) {
  return {
    x: x,
    y: 40 + Math.random() * (groundY - 260),   // upper part of the sky
    width: 70 + Math.random() * 60,
    height: 22 + Math.random() * 12,
    speed: CONFIG.cloudSpeed * (0.6 + Math.random() * 0.8)   // each drifts a bit differently
  };
}

function createClouds() {
  clouds = [];
  for (let i = 0; i < CONFIG.cloudCount; i++) {
    // Spread the starting clouds across the whole screen
    clouds.push(createCloud(Math.random() * CONFIG.canvasWidth));
  }
}

function updateClouds(dt) {
  for (const cloud of clouds) {
    cloud.x -= cloud.speed * dt;

    // When a cloud has fully left the screen, recycle it just past the right edge
    if (cloud.x + cloud.width < 0) {
      Object.assign(cloud, createCloud(CONFIG.canvasWidth + Math.random() * 40));
    }
  }
}

function drawClouds() {
  for (const cloud of clouds) {
    // A blocky cloud: a wide base, a smaller bump on top, and a light blue underside
    ctx.fillStyle = CONFIG.cloudColor;
    ctx.fillRect(cloud.x, cloud.y + cloud.height * 0.4, cloud.width, cloud.height * 0.6);
    ctx.fillRect(cloud.x + cloud.width * 0.2, cloud.y, cloud.width * 0.45, cloud.height * 0.6);
    ctx.fillStyle = CONFIG.cloudShadeColor;
    ctx.fillRect(cloud.x, cloud.y + cloud.height - 5, cloud.width, 5);
  }
}

// ---------------------------------------------------------------------
// 5. RESET AND GAME OVER
// ---------------------------------------------------------------------
// Puts everything back to the starting state, keeping the session's best score
function resetGame() {
  bird.y = birdStartY;
  bird.velocityY = 0;
  pipes = [createPipe(spawnX)];
  score = 0;
  readyTimer = 0;
  gameState = "title";
}

function endGame() {
  gameState = "gameover";
  gameOverTimer = 0;
  playCrashSound();
  if (score > bestScore) {
    bestScore = score;
    saveBestScore(bestScore);
  }
}

// ---------------------------------------------------------------------
// 6. INPUT: one handler for space, click, and touch
// ---------------------------------------------------------------------
function flap() {
  // Replaces the current vertical speed with a fixed upward speed
  bird.velocityY = -CONFIG.flapStrength;
  playFlapSound();
}

// What an input does depends on the current state
function handleInput() {
  ensureAudio();   // browsers only allow sound after a user action like this one
  if (gameState === "title") {
    gameState = "playing";   // the first flap starts the game
    flap();
  } else if (gameState === "playing") {
    flap();
  } else if (gameState === "gameover") {
    // Ignored during the restart delay, so an accidental tap can't skip the results
    if (gameOverTimer >= CONFIG.restartDelay) {
      resetGame();
    }
  }
}

// Keyboard: spacebar. "e.repeat" is true when the key is being held down,
// so we ignore it. One press = one action.
window.addEventListener("keydown", function (e) {
  if (e.code === "Space") {
    e.preventDefault();      // stops the page from scrolling on space
    if (!e.repeat) {
      handleInput();
    }
  } else if (e.code === "KeyM" && !e.repeat) {
    soundEnabled = !soundEnabled;   // M mutes and unmutes the sound
  }
});

// Mouse and touch: "pointerdown" covers both with a single event,
// which avoids the double flap you can get from separate touch + click events.
canvas.addEventListener("pointerdown", function (e) {
  e.preventDefault();

  // On the title screen, tapping a swatch picks a color instead of starting the game
  if (gameState === "title") {
    const index = getSwatchAt(e);
    if (index !== -1) {
      setBirdColor(index);
      return;   // stop here so this tap doesn't also start the game
    }
  }

  handleInput();
});

// Some touch browsers only allow audio to start when a tap ENDS (not when it
// begins), so we also try to start the audio system on release.
window.addEventListener("pointerup", ensureAudio);

// ---------------------------------------------------------------------
// 7. COLLISION: does the bird overlap a pipe or the ground?
// ---------------------------------------------------------------------
function birdHitsPipe(pipe) {
  // The bird's collision box is an upright square, slightly smaller than the
  // drawn bird (hitboxShrink). It does NOT rotate with the tilt.
  const shrink = CONFIG.hitboxShrink;
  const left = bird.x + shrink;
  const right = bird.x + CONFIG.birdSize - shrink;
  const top = bird.y + shrink;
  const bottom = bird.y + CONFIG.birdSize - shrink;

  // Is the bird horizontally inside this pipe pair's columns?
  const overlapsColumn = right > pipe.x && left < pipe.x + CONFIG.pipeWidth;
  if (!overlapsColumn) {
    return false;
  }

  // If so, it is safe only while fully inside the gap
  const gapBottom = pipe.gapTop + CONFIG.pipeGap;
  return top < pipe.gapTop || bottom > gapBottom;
}

function birdHitsGround() {
  return bird.y + CONFIG.birdSize - CONFIG.hitboxShrink > groundY;
}

// ---------------------------------------------------------------------
// 7b. SPEED: pipes speed up gradually as the score rises, up to a cap.
//     It is calculated from the score, so it resets automatically on restart.
// ---------------------------------------------------------------------
function getPipeSpeed() {
  const speed = CONFIG.pipeSpeed + score * CONFIG.speedIncreasePerPoint;
  return Math.min(speed, CONFIG.maxPipeSpeed);
}

// ---------------------------------------------------------------------
// 8. UPDATE: advance the game by "dt" seconds, depending on the state
// ---------------------------------------------------------------------
function update(dt) {
  if (gameState === "title") {
    // Clouds keep drifting, and the bird floats gently while waiting for the first flap
    updateClouds(dt);
    readyTimer += dt;
    bird.y = birdStartY + Math.sin(readyTimer * CONFIG.readyBobSpeed) * CONFIG.readyBobAmount;
    return;
  }

  if (gameState === "gameover") {
    // The world is frozen; we only count up the restart delay
    gameOverTimer += dt;
    return;
  }

  // ---- gameState === "playing" ----

  updateClouds(dt);

  // --- Bird physics ---
  // Gravity speeds the bird up downward, capped at the max fall speed
  bird.velocityY += CONFIG.gravity * dt;
  if (bird.velocityY > CONFIG.maxFallSpeed) {
    bird.velocityY = CONFIG.maxFallSpeed;
  }
  bird.y += bird.velocityY * dt;

  // The ceiling is NOT deadly: the bird just stops at the top edge,
  // then gravity pulls it back down.
  if (bird.y < 0) {
    bird.y = 0;
    bird.velocityY = 0;
  }

  // --- Pipes ---
  // Scroll every pipe to the left
  for (const pipe of pipes) {
    pipe.x -= getPipeSpeed() * dt;
  }

  // Spawn a new pair once the newest one has moved far enough left
  const newest = pipes[pipes.length - 1];
  if (newest.x <= spawnX - CONFIG.pipeSpacing) {
    pipes.push(createPipe(newest.x + CONFIG.pipeSpacing));
  }

  // Remove pairs that have fully left the screen
  pipes = pipes.filter(function (pipe) {
    return pipe.x + CONFIG.pipeWidth > 0;
  });

  // --- Scoring: +1 when the bird's left edge passes a pair's right edge ---
  for (const pipe of pipes) {
    if (!pipe.scored && pipe.x + CONFIG.pipeWidth < bird.x) {
      pipe.scored = true;
      score += 1;
      playScoreSound();
    }
  }

  // --- Collisions: a crash freezes the world and shows the game over screen ---
  if (birdHitsGround() || pipes.some(birdHitsPipe)) {
    endGame();
  }
}

// ---------------------------------------------------------------------
// 9. DRAW HELPERS
// ---------------------------------------------------------------------
// Where swatch number i sits on the canvas
function getSwatchRect(i) {
  const count = BIRD_COLORS.length;
  const totalWidth = count * CONFIG.swatchSize + (count - 1) * CONFIG.swatchGap;
  const startX = (CONFIG.canvasWidth - totalWidth) / 2;   // centers the whole row
  return {
    x: startX + i * (CONFIG.swatchSize + CONFIG.swatchGap),
    y: CONFIG.swatchY,
    size: CONFIG.swatchSize
  };
}

// Which swatch (if any) did this tap or click land on? Returns -1 for none.
function getSwatchAt(event) {
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * (CONFIG.canvasWidth / bounds.width);
  const y = (event.clientY - bounds.top) * (CONFIG.canvasHeight / bounds.height);
  const pad = CONFIG.swatchGap / 2;   // a slightly bigger target is easier to tap

  for (let i = 0; i < BIRD_COLORS.length; i++) {
    const s = getSwatchRect(i);
    if (x >= s.x - pad && x <= s.x + s.size + pad &&
        y >= s.y - pad && y <= s.y + s.size + pad) {
      return i;
    }
  }
  return -1;
}

// Draws the row of squares, with a white ring around the selected one
function drawSwatches() {
  for (let i = 0; i < BIRD_COLORS.length; i++) {
    const s = getSwatchRect(i);
    ctx.fillStyle = BIRD_COLORS[i].fill;
    ctx.fillRect(s.x, s.y, s.size, s.size);
    ctx.strokeStyle = BIRD_COLORS[i].outline;
    ctx.lineWidth = 3;
    ctx.strokeRect(s.x + 1.5, s.y + 1.5, s.size - 3, s.size - 3);

    if (i === birdColorIndex) {
      ctx.strokeStyle = CONFIG.textColor;
      ctx.lineWidth = 4;
      ctx.strokeRect(s.x - 5, s.y - 5, s.size + 10, s.size + 10);
    }
  }
}

// Draws text with a dark outline so it's readable on any background
function drawText(text, x, y, size, align) {
  ctx.font = "bold " + size + "px Arial, sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.lineJoin = "round";
  ctx.strokeStyle = CONFIG.textOutlineColor;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = CONFIG.textColor;
  ctx.fillText(text, x, y);
}

// Maps the bird's vertical speed to a tilt angle in radians:
//   rising  (negative speed): tilts from 0 up to -tiltUpDeg right after a flap
//   falling (positive speed): tilts from 0 down to +tiltDownDeg at full fall speed
function getBirdAngle() {
  let degrees;
  if (bird.velocityY < 0) {
    degrees = (bird.velocityY / CONFIG.flapStrength) * CONFIG.tiltUpDeg;
  } else {
    degrees = (bird.velocityY / CONFIG.maxFallSpeed) * CONFIG.tiltDownDeg;
  }
  return degrees * Math.PI / 180;
}

// One pipe rectangle with a darker outline and a darker band at the gap end.
// The far end of each pipe is drawn off-screen (top pipe) or under the ground
// (bottom pipe) using pipeOverscan, so its outline never shows.
function drawPipePart(x, y, width, height, capAtBottom) {
  if (height <= 0) {
    return;
  }

  // Body
  ctx.fillStyle = CONFIG.pipeColor;
  ctx.fillRect(x, y, width, height);

  // Darker band (the "cap") on the end that faces the gap
  const capHeight = Math.min(CONFIG.pipeCapHeight, height);
  const capY = capAtBottom ? y + height - capHeight : y;
  ctx.fillStyle = CONFIG.pipeDarkColor;
  ctx.fillRect(x, capY, width, capHeight);

  // Outline around the whole part, with a lighter fill inside the cap
  ctx.fillStyle = CONFIG.pipeColor;
  ctx.fillRect(x + 3, capY + 3, width - 6, capHeight - 6);
  ctx.strokeStyle = CONFIG.pipeDarkColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, width - 3, height - 3);
}

// ---------------------------------------------------------------------
// 10. DRAW: paint everything. The camera never moves (locked Y axis).
//     Draw order, back to front: background, clouds, pipes, ground, bird, score text,
//     then the game over overlay (plan.md, section 4)
// ---------------------------------------------------------------------
function draw() {
  // Background
  ctx.fillStyle = CONFIG.skyColor;
  ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

  // Clouds (behind the pipes)
  drawClouds();

  // Pipes: a top part and a bottom part for each pair
  for (const pipe of pipes) {
    const gapBottom = pipe.gapTop + CONFIG.pipeGap;
    drawPipePart(pipe.x, -CONFIG.pipeOverscan, CONFIG.pipeWidth, pipe.gapTop + CONFIG.pipeOverscan, true);
    drawPipePart(pipe.x, gapBottom, CONFIG.pipeWidth, groundY - gapBottom + CONFIG.pipeOverscan, false);
  }

  // Ground strip: grass green with a lighter top edge and a dark line
  // (drawn after the pipes so it covers their bottom ends)
  ctx.fillStyle = CONFIG.groundColor;
  ctx.fillRect(0, groundY, CONFIG.canvasWidth, CONFIG.groundHeight);
  ctx.fillStyle = CONFIG.groundTopColor;
  ctx.fillRect(0, groundY, CONFIG.canvasWidth, 12);
  ctx.fillStyle = CONFIG.groundLineColor;
  ctx.fillRect(0, groundY, CONFIG.canvasWidth, 3);

  // Bird: a yellow square rotated around its center to match its speed
  const half = CONFIG.birdSize / 2;
  ctx.save();
  ctx.translate(bird.x + half, bird.y + half);
  ctx.rotate(getBirdAngle());
  ctx.fillStyle = BIRD_COLORS[birdColorIndex].fill;
  ctx.fillRect(-half, -half, CONFIG.birdSize, CONFIG.birdSize);
  ctx.strokeStyle = BIRD_COLORS[birdColorIndex].outline;
  ctx.lineWidth = 3;
  ctx.strokeRect(-half + 1.5, -half + 1.5, CONFIG.birdSize - 3, CONFIG.birdSize - 3);
  ctx.restore();

  // Score top left, best score top right
  drawText(String(score), 14, 12, 36, "left");
  drawText("BEST: " + bestScore, CONFIG.canvasWidth - 14, 18, 22, "right");

  // Title screen text (shown at the start, and again after you restart from a game over)
  if (gameState === "title") {
    const titleCenterX = CONFIG.canvasWidth / 2;
    drawText("Flappy Block", titleCenterX, 140, 48, "center");
    drawText("Click or press space to start", titleCenterX, 400, 20, "center");
    drawSwatches();
  }

  // Game over screen: dim the world and show the results
  if (gameState === "gameover") {
    ctx.fillStyle = CONFIG.overlayColor;
    ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

    const centerX = CONFIG.canvasWidth / 2;
    drawText("Game Over", centerX, 190, 48, "center");
    drawText("Score: " + score, centerX, 270, 30, "center");
    drawText("Best: " + bestScore, centerX, 315, 30, "center");

    // The restart prompt only appears once input is accepted again
    if (gameOverTimer >= CONFIG.restartDelay) {
      drawText("Tap or press space to restart", centerX, 390, 20, "center");
    }
  }
}

// ---------------------------------------------------------------------
// 11. GAME LOOP: runs every frame. Uses real elapsed time so the game runs
//     at the same speed on 60 Hz and high-refresh screens.
// ---------------------------------------------------------------------
let lastTime = null;

function gameLoop(timestamp) {
  if (lastTime === null) {
    lastTime = timestamp;   // first frame: no time has passed yet
  }

  // Seconds since the last frame, capped so tab switching can't teleport the bird
  let dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;
  if (dt > CONFIG.maxDeltaTime) {
    dt = CONFIG.maxDeltaTime;
  }

  update(dt);
  draw();
  requestAnimationFrame(gameLoop);
}

// ---------------------------------------------------------------------
// 12. START
// ---------------------------------------------------------------------
createClouds();
resetGame();
requestAnimationFrame(gameLoop);
