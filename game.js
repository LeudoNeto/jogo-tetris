// ============================================================
//  TETRIS PREMIUM — game.js
//  Full Tetris engine with animations, scoring, and effects
// ============================================================

'use strict';

// ── Canvas Setup ──────────────────────────────────────────────
const canvas      = document.getElementById('tetrisCanvas');
const ctx         = canvas.getContext('2d');
const nextCanvas  = document.getElementById('nextCanvas');
const nextCtx     = nextCanvas.getContext('2d');

// Board dimensions
const COLS      = 10;
const ROWS      = 20;
const CELL      = canvas.width / COLS;   // 30px
const NEXT_CELL = 30;

// ── Piece Definitions ─────────────────────────────────────────
const TETROMINOES = {
  I: {
    shape: [[1,1,1,1]],
    color: '#06b6d4',       // cyan
    glow:  'rgba(6,182,212,0.5)',
  },
  O: {
    shape: [[1,1],[1,1]],
    color: '#f59e0b',       // amber
    glow:  'rgba(245,158,11,0.5)',
  },
  T: {
    shape: [[0,1,0],[1,1,1]],
    color: '#7c3aed',       // purple
    glow:  'rgba(124,58,237,0.5)',
  },
  S: {
    shape: [[0,1,1],[1,1,0]],
    color: '#10b981',       // green
    glow:  'rgba(16,185,129,0.5)',
  },
  Z: {
    shape: [[1,1,0],[0,1,1]],
    color: '#ef4444',       // red
    glow:  'rgba(239,68,68,0.5)',
  },
  J: {
    shape: [[1,0,0],[1,1,1]],
    color: '#3b82f6',       // blue
    glow:  'rgba(59,130,246,0.5)',
  },
  L: {
    shape: [[0,0,1],[1,1,1]],
    color: '#f97316',       // orange
    glow:  'rgba(249,115,22,0.5)',
  },
};

const PIECE_KEYS = Object.keys(TETROMINOES);

// ── Scoring ───────────────────────────────────────────────────
const BASE_SCORES   = { 1: 100, 2: 300, 3: 500, 4: 800 };
const SOFT_DROP_PTS = 1;
const HARD_DROP_PTS = 2;
const LINES_PER_LVL = 10;

// ── State ─────────────────────────────────────────────────────
let board        = [];
let currentPiece = null;
let nextPiece    = null;
let score        = 0;
let leaderboard  = loadLeaderboard();
let leaderboardSort = 'score'; // 'score', 'level', or 'lines'
let highscore    = leaderboard.length > 0 ? leaderboard[0].score : 0;
let level        = 1;
let linesCleared = 0;
let linesThisLvl = 0;
let gameState    = 'idle';   // idle | playing | paused | over | attract
let dropInterval = null;
let lastTime     = 0;
let dropCounter  = 0;
let dropDelay    = 800;      // ms per row
let muted        = false;
let combo        = 0;
let comboTimer   = null;
// ── Attract mode & AI ─────────────────────────────────────────
let attractTimer  = null;
const ATTRACT_DELAY = 30000; // ms of inactivity → attract mode
let aiInterval    = null;
let aiTarget      = null;    // { rotation, x } from getBestMove
let aiCurrentRot  = 0;

// ── AudioContext (simple synth) ───────────────────────────────
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playTone(freq, type = 'square', duration = 0.08, vol = 0.1) {
  if (muted) return;
  try {
    const ac  = getAudioCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration);
  } catch (_) {}
}

function playMove()       { playTone(220, 'square', 0.05, 0.06); }
function playRotate()     { playTone(330, 'sine', 0.07, 0.08); }
function playDrop()       { playTone(150, 'square', 0.1, 0.12); }
function playLineClear(n) {
  const freqs = [523, 659, 784, 1047];
  freqs.slice(0, n).forEach((f, i) => {
    setTimeout(() => playTone(f, 'sine', 0.15, 0.15), i * 60);
  });
}
function playLevelUp() {
  [523, 659, 784, 1047, 1319].forEach((f, i) => {
    setTimeout(() => playTone(f, 'sine', 0.18, 0.2), i * 80);
  });
}
function playGameOver() {
  [400, 300, 200, 150].forEach((f, i) => {
    setTimeout(() => playTone(f, 'sawtooth', 0.25, 0.2), i * 120);
  });
}

// ── Leaderboard ───────────────────────────────────────────────
function loadLeaderboard() {
  try { return JSON.parse(localStorage.getItem('tetris_lb') || '[]'); }
  catch (_) { return []; }
}

function addToLeaderboard(newScore, lvl, lines, nickname = '') {
    const lb = loadLeaderboard();
    lb.push({ 
        score: newScore, 
        level: lvl, 
        lines, 
        nickname: nickname.trim().substring(0, 10) // Limit to 10 characters
    });
    lb.sort((a, b) => b.score - a.score);
    const top5 = lb.slice(0, 5);
    localStorage.setItem('tetris_lb', JSON.stringify(top5));
    leaderboard = top5;
    if (top5.length > 0) {
        highscore = top5[0].score;
        localStorage.setItem('tetris_hs', String(highscore));
    }
    return top5;
}

function renderLeaderboardTo(tbody) {
    if (!tbody) return;
    const medals = ['🥇', '🥈', '🥉'];
    if (leaderboard.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="lb-empty">Nenhuma pontuação ainda — seja o primeiro!</td></tr>`;
        return;
    }
    tbody.innerHTML = leaderboard.map((e, i) => `
        <tr class="lb-row ${i < 3 ? 'lb-top' + (i + 1) : ''}">
            <td class="lb-rank">${medals[i] || '#' + (i + 1)}</td>
            <td class="lb-nickname">${e.nickname || 'Anônimo'}</td>
            <td class="lb-score">${e.score.toLocaleString('pt-BR')}</td>
            <td>${e.level}</td>
        </tr>
    `).join('');
}

function renderLeaderboard() {
    const tbody = document.getElementById('leaderboardBody');
    renderLeaderboardTo(tbody);
}

   function getLeaderboardSortedBy(key) {
     const sorted = [...leaderboard];
     if (key === 'score') {
       sorted.sort((a, b) => b.score - a.score);
     } else if (key === 'level') {
       sorted.sort((a, b) => b.level - a.level);
     } else if (key === 'lines') {
       sorted.sort((a, b) => b.lines - a.lines);
     }
     return sorted;
   }

    function renderLeaderboardOverlay() {
      const tbody = document.getElementById('leaderboardBodyOverlay');
      const thead = document.querySelector('#leaderboardOverlay table thead');
      if (!tbody) return;
      const sorted = getLeaderboardSortedBy(leaderboardSort);
      const medals = ['🥇', '🥈', '🥉'];
      if (sorted.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="lb-empty">Nenhuma pontuação ainda — seja o primeiro!</td></tr>`;
        // Update header to have 3 columns
        let headerHTML = '';
        if (leaderboardSort === 'score') {
          headerHTML = `
            <tr>
              <th>#</th>
              <th>NICKNAME</th>
              <th>PONTUAÇÃO</th>
            </tr>
          `;
        } else if (leaderboardSort === 'level') {
          headerHTML = `
            <tr>
              <th>#</th>
              <th>NICKNAME</th>
              <th>NÍVEL</th>
            </tr>
          `;
        } else if (leaderboardSort === 'lines') {
          headerHTML = `
            <tr>
              <th>#</th>
              <th>NICKNAME</th>
              <th>LINHAS</th>
            </tr>
          `;
        }
        thead.innerHTML = headerHTML;
        return;
      }
      
      // Update header based on sort type
      let headerHTML = '';
      if (leaderboardSort === 'score') {
        headerHTML = `
          <tr>
            <th>#</th>
            <th>NICKNAME</th>
            <th>PONTUAÇÃO</th>
          </tr>
        `;
      } else if (leaderboardSort === 'level') {
        headerHTML = `
          <tr>
            <th>#</th>
            <th>NICKNAME</th>
            <th>NÍVEL</th>
          </tr>
        `;
      } else if (leaderboardSort === 'lines') {
        headerHTML = `
          <tr>
            <th>#</th>
            <th>NICKNAME</th>
            <th>LINHAS</th>
          </tr>
        `;
      }
      thead.innerHTML = headerHTML;
      
      // Update rows
      tbody.innerHTML = sorted.map((e, i) => {
        let rowHTML = '';
        if (leaderboardSort === 'score') {
          rowHTML = `
            <tr class="lb-row ${i < 3 ? 'lb-top' + (i + 1) : ''}">
              <td class="lb-rank">${medals[i] || '#' + (i + 1)}</td>
              <td class="lb-nickname">${e.nickname || 'Anônimo'}</td>
              <td class="lb-score">${e.score.toLocaleString('pt-BR')}</td>
            </tr>
          `;
        } else if (leaderboardSort === 'level') {
          rowHTML = `
            <tr class="lb-row ${i < 3 ? 'lb-top' + (i + 1) : ''}">
              <td class="lb-rank">${medals[i] || '#' + (i + 1)}</td>
              <td class="lb-nickname">${e.nickname || 'Anônimo'}</td>
              <td>${e.level}</td>
            </tr>
          `;
        } else if (leaderboardSort === 'lines') {
          rowHTML = `
            <tr class="lb-row ${i < 3 ? 'lb-top' + (i + 1) : ''}">
              <td class="lb-rank">${medals[i] || '#' + (i + 1)}</td>
              <td class="lb-nickname">${e.nickname || 'Anônimo'}</td>
              <td>${e.lines}</td>
            </tr>
          `;
        }
        return rowHTML;
      }).join('');
    }

    function updateLeaderboardSortLabel() {
      const labelMap = {
        'score': 'PONTUAÇÃO',
        'level': 'NÍVEL',
        'lines': 'LINHAS'
      };
      const label = document.getElementById('leaderboardSortLabel');
      if (label) {
        label.textContent = labelMap[leaderboardSort] || 'PONTUAÇÃO';
      }
    }
 
function showLeaderboardOverlay() {
     document.getElementById('leaderboardOverlay').classList.remove('hidden');
     renderLeaderboardOverlay();
     updateLeaderboardSortLabel();
 }
 
function hideLeaderboardOverlay() {
     document.getElementById('leaderboardOverlay').classList.add('hidden');
     // Remove active-card class from all cards
     const cards = ['highscoreCard', 'scoreCard', 'levelCard', 'linesCard'];
     cards.forEach(id => {
       const card = document.getElementById(id);
       if (card) {
         card.classList.remove('active-card');
       }
     });
 }
 
 
 // ── Attract-mode timer ────────────────────────────────────────
function startAttractTimer() {
  clearTimeout(attractTimer);
  attractTimer = setTimeout(startAttract, ATTRACT_DELAY);
}

function stopAttractTimer() {
  clearTimeout(attractTimer);
  attractTimer = null;
}

// ── Attract mode ──────────────────────────────────────────────
function startAttract() {
    stopAttractTimer();
    if (gameState === 'playing') return;
    board        = createBoard();
    score        = 0;
    level        = 1;
    linesCleared = 0;
    linesThisLvl = 0;
    dropDelay    = 550;
    combo        = 0;
    currentPiece = null;
    nextPiece    = null;
    hideAllOverlays();
    updateScoreUI();
    updateLevelUI();
    updateLinesUI();
    updateProgressUI();
    document.getElementById('comboCard').classList.add('hidden');
    showOverlay('attractOverlay');
    gameState = 'attract';
    spawnNext();
    startAI();
    renderLeaderboard();
}

function stopAttract() {
    if (gameState !== 'attract') return;
    stopAI();
    stopAttractTimer();
    document.getElementById('attractOverlay').classList.add('hidden');
    board        = createBoard();
    currentPiece = null;
    nextPiece    = null;
    gameState    = 'idle';
    showOverlay('startOverlay');
}

// ── AI ────────────────────────────────────────────────────────
function startAI() {
  stopAI();
  aiTarget     = null;
  aiCurrentRot = 0;
  aiInterval   = setInterval(aiTick, 110);
}

function stopAI() {
  clearInterval(aiInterval);
  aiInterval = null;
}

function aiTick() {
  if (gameState !== 'attract') { stopAI(); return; }
  if (!currentPiece) return;

  if (!aiTarget) {
    aiTarget     = getBestMove(currentPiece, board);
    aiCurrentRot = 0;
  }

  const { rotation: targetRot, x: targetX } = aiTarget;

  // Step 1 – apply pending rotations one at a time
  if (aiCurrentRot < targetRot) {
    tryRotate();
    aiCurrentRot++;
    drawFrame();
    return;
  }

  // Step 2 – slide horizontally one column at a time
  if (currentPiece.x !== targetX) {
    const dir = targetX > currentPiece.x ? 1 : -1;
    if (!collides(currentPiece, board, dir)) {
      currentPiece.x += dir;
    } else {
      currentPiece.x = targetX; // blocked – snap to avoid loop
    }
    drawFrame();
    return;
  }

  // Step 3 – hard-drop to resting position then lock
  aiTarget = null;
  while (!collides(currentPiece, board, 0, 1)) currentPiece.y++;
  drawFrame();
  lockPiece();
}

function evaluateBoard(testBoard) {
  const heights = Array(COLS).fill(0);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (testBoard[r][c]) { heights[c] = ROWS - r; break; }
    }
  }
  const aggregateHeight = heights.reduce((s, h) => s + h, 0);

  let completeLines = 0;
  for (let r = 0; r < ROWS; r++) {
    if (testBoard[r].every(Boolean)) completeLines++;
  }

  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let found = false;
    for (let r = 0; r < ROWS; r++) {
      if (testBoard[r][c]) found = true;
      else if (found) holes++;
    }
  }

  let bumpiness = 0;
  for (let c = 0; c < COLS - 1; c++) {
    bumpiness += Math.abs(heights[c] - heights[c + 1]);
  }

  return (
    -0.510066 * aggregateHeight +
     0.760666 * completeLines  +
    -0.35663  * holes          +
    -0.184483 * bumpiness
  );
}

function getBestMove(piece, board) {
  let bestScore    = -Infinity;
  let bestRotation = 0;
  let bestX        = piece.x;
  let shape        = piece.shape.map(r => [...r]);

  for (let rot = 0; rot < 4; rot++) {
    const w = shape[0].length;
    for (let x = 0; x <= COLS - w; x++) {
      const testPiece = { x, y: 0, shape };
      if (collides(testPiece, board)) continue;

      // Drop to resting position
      let dy = 0;
      while (!collides(testPiece, board, 0, dy + 1)) dy++;
      testPiece.y = dy;

      // Simulate placement on a scratch board
      const testBoard = board.map(r => [...r]);
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          const ny = testPiece.y + r;
          const nx = x + c;
          if (ny >= 0 && ny < ROWS) testBoard[ny][nx] = 1;
        }
      }

      const s = evaluateBoard(testBoard);
      if (s > bestScore) { bestScore = s; bestRotation = rot; bestX = x; }
    }
    shape = rotate(shape);
  }
  return { rotation: bestRotation, x: bestX };
}

// ── Board Utilities ───────────────────────────────────────────
function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function randomPiece() {
  const key   = PIECE_KEYS[Math.floor(Math.random() * PIECE_KEYS.length)];
  const def   = TETROMINOES[key];
  const shape = def.shape.map(r => [...r]);
  return {
    key,
    shape,
    color: def.color,
    glow:  def.glow,
    x: Math.floor((COLS - shape[0].length) / 2),
    y: 0,
  };
}

function rotate(shape) {
  const rows = shape.length, cols = shape[0].length;
  const rotated = Array.from({ length: cols }, (_, c) =>
    Array.from({ length: rows }, (_, r) => shape[rows - 1 - r][c])
  );
  return rotated;
}

function collides(piece, board, dx = 0, dy = 0, shape = null) {
  const s = shape || piece.shape;
  for (let r = 0; r < s.length; r++) {
    for (let c = 0; c < s[r].length; c++) {
      if (!s[r][c]) continue;
      const nx = piece.x + c + dx;
      const ny = piece.y + r + dy;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function lockPiece() {
  for (let r = 0; r < currentPiece.shape.length; r++) {
    for (let c = 0; c < currentPiece.shape[r].length; c++) {
      if (!currentPiece.shape[r][c]) continue;
      const ny = currentPiece.y + r;
      const nx = currentPiece.x + c;
      if (ny < 0) {
        // Piece locked above board → game over
        triggerGameOver();
        return;
      }
      board[ny][nx] = { color: currentPiece.color, glow: currentPiece.glow };
    }
  }
  // Null out immediately so the game loop and held keys can't re-lock
  // this same piece while the async flash animation runs.
  currentPiece = null;
  clearLines();
}

function clearLines() {
  const full = [];
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(cell => cell !== null)) full.push(r);
  }

  if (full.length === 0) {
    combo = 0;
    updateComboUI();
    spawnNext();
    return;
  }

  // Flash animation then remove
  flashLines(full, () => {
    // Remove all full rows at once (avoid index-shift bug with sequential splice+unshift)
    const fullSet = new Set(full);
    const remaining = board.filter((_, r) => !fullSet.has(r));
    const emptyRows = Array.from({ length: full.length }, () => Array(COLS).fill(null));
    board.length = 0;
    board.push(...emptyRows, ...remaining);

    const n        = full.length;
    const pts      = BASE_SCORES[n] * level;
    score         += pts;
    linesCleared  += n;
    linesThisLvl  += n;

    // Combo
    combo++;
    if (combo > 1) {
      const bonus = (combo - 1) * 50 * level;
      score += bonus;
      showFloatingText(`COMBO x${combo}! +${bonus}`, 'combo');
    }
    updateComboUI();

    // Labels
    const labels = { 1: null, 2: 'DOUBLE!', 3: 'TRIPLE!', 4: 'TETRIS!' };
    const label  = labels[n];
    if (label) {
      showFloatingText(label, n === 4 ? 'tetris' : n === 3 ? 'triple' : '');
    }

    showFloatingText(`+${pts}`, '');
    playLineClear(n);
    updateUI();
    checkLevelUp();
    spawnNext();
  });
}

function flashLines(rows, callback) {
  let count = 0;
  const max = 4;
  const tick = () => {
    rows.forEach(r => {
      board[r].forEach((cell, c) => {
        board[r][c] = count % 2 === 0
          ? { color: '#ffffff', glow: 'rgba(255,255,255,0.8)' }
          : null;
      });
    });
    drawBoard();
    if (currentPiece) drawPiece(currentPiece);
    count++;
    if (count < max) setTimeout(tick, 60);
    else callback();
  };
  tick();
}

function checkLevelUp() {
  if (linesThisLvl >= LINES_PER_LVL) {
    linesThisLvl -= LINES_PER_LVL;
    level++;
    dropDelay = Math.max(80, 800 - (level - 1) * 70);
    playLevelUp();
    showFloatingText(`NÍVEL ${level}!`, 'level');
    updateUI();
  }
}

function spawnNext() {
  currentPiece = nextPiece || randomPiece();
  nextPiece    = randomPiece();
  drawNext();

  if (collides(currentPiece, board)) {
    triggerGameOver();
  }
}

// ── Wall kick (simple SRS-lite) ───────────────────────────────
const KICKS = [
  [0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1],
];

function tryRotate() {
  const rotated = rotate(currentPiece.shape);
  for (const [dx, dy] of KICKS) {
    if (!collides(currentPiece, board, dx, dy, rotated)) {
      currentPiece.shape = rotated;
      currentPiece.x    += dx;
      currentPiece.y    += dy;
      playRotate();
      return;
    }
  }
}

// ── Ghost piece (shadow) ──────────────────────────────────────
function getGhostY() {
  let dy = 0;
  while (!collides(currentPiece, board, 0, dy + 1)) dy++;
  return currentPiece.y + dy;
}

// ── Input ─────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (gameState === 'attract') { stopAttract(); return; }
  if (gameState === 'idle' && e.key === 'Enter') { startGame(); return; }
  if (gameState !== 'playing' && gameState !== 'paused') return;

  if (e.key === 'p' || e.key === 'P') { togglePause(); return; }
  if (gameState !== 'playing') return;
  // Ignore movement keys while the piece is being cleared (currentPiece is null
  // between lockPiece() and spawnNext(), i.e. during the flash animation).
  if (!currentPiece) return;

  switch (e.key) {
    case 'ArrowLeft':
      e.preventDefault();
      if (!collides(currentPiece, board, -1)) { currentPiece.x--; playMove(); }
      break;
    case 'ArrowRight':
      e.preventDefault();
      if (!collides(currentPiece, board, 1)) { currentPiece.x++; playMove(); }
      break;
    case 'ArrowDown':
      e.preventDefault();
      if (!collides(currentPiece, board, 0, 1)) {
        currentPiece.y++;
        score += SOFT_DROP_PTS;
        updateScoreUI();
      } else {
        lockAndNext();
      }
      break;
    case 'ArrowUp':
      e.preventDefault();
      tryRotate();
      break;
    case ' ':
      e.preventDefault();
      hardDrop();
      break;
  }
  drawFrame();
});

function hardDrop() {
  let dy = 0;
  while (!collides(currentPiece, board, 0, dy + 1)) dy++;
  score += dy * HARD_DROP_PTS;
  updateScoreUI();
  currentPiece.y += dy;
  playDrop();
  lockAndNext();
  drawFrame();
}

function lockAndNext() {
  lockPiece();
}

// ── Game Loop ─────────────────────────────────────────────────
function gameLoop(timestamp) {
  if (gameState !== 'playing') return;

  const delta = timestamp - lastTime;
  lastTime    = timestamp;
  dropCounter += delta;

  // currentPiece is null while the line-clear flash animation is running;
  // skip the drop tick entirely to avoid a double-lock.
  if (currentPiece && dropCounter >= dropDelay) {
    dropCounter = 0;
    if (!collides(currentPiece, board, 0, 1)) {
      currentPiece.y++;
    } else {
      lockAndNext();
    }
  }

  drawFrame();
  requestAnimationFrame(gameLoop);
}

function startLoop() {
  lastTime    = performance.now();
  dropCounter = 0;
  requestAnimationFrame(gameLoop);
}

// ── Draw ─────────────────────────────────────────────────────
function drawCell(context, x, y, size, color, glow, alpha = 1) {
  context.save();
  context.globalAlpha = alpha;

  // Shadow / glow
  if (glow) {
    context.shadowColor = glow;
    context.shadowBlur  = 12;
  }

  // Main fill with gradient
  const grad = context.createLinearGradient(
    x * size, y * size,
    x * size + size, y * size + size
  );
  grad.addColorStop(0, lightenColor(color, 30));
  grad.addColorStop(1, color);
  context.fillStyle = grad;
  context.beginPath();
  context.roundRect(
    x * size + 1, y * size + 1,
    size - 2, size - 2,
    3
  );
  context.fill();

  // Inner shine
  context.shadowBlur = 0;
  context.globalAlpha = alpha * 0.35;
  context.fillStyle = 'rgba(255,255,255,0.8)';
  context.beginPath();
  context.roundRect(
    x * size + 3, y * size + 3,
    (size - 6) * 0.6, (size - 6) * 0.35,
    2
  );
  context.fill();

  context.restore();
}

function lightenColor(hex, pct) {
  const num  = parseInt(hex.slice(1), 16);
  const r    = Math.min(255, (num >> 16) + pct);
  const g    = Math.min(255, ((num >> 8) & 0xff) + pct);
  const b    = Math.min(255, (num & 0xff) + pct);
  return `rgb(${r},${g},${b})`;
}

function drawBoard() {
  // Clear
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Grid lines (subtle)
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 0.5;
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * CELL);
    ctx.lineTo(canvas.width, r * CELL);
    ctx.stroke();
  }
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * CELL, 0);
    ctx.lineTo(c * CELL, canvas.height);
    ctx.stroke();
  }

  // Placed cells
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      if (cell) drawCell(ctx, c, r, CELL, cell.color, cell.glow);
    }
  }
}

function drawPiece(piece, context = ctx, cellSize = CELL, offsetX = 0, offsetY = 0, alpha = 1) {
  piece.shape.forEach((row, r) => {
    row.forEach((val, c) => {
      if (!val) return;
      drawCell(
        context,
        piece.x + c + offsetX,
        piece.y + r + offsetY,
        cellSize,
        piece.color,
        piece.glow,
        alpha
      );
    });
  });
}

function drawGhost() {
  const ghostY = getGhostY();
  ctx.save();
  currentPiece.shape.forEach((row, r) => {
    row.forEach((val, c) => {
      if (!val) return;
      const gx = (currentPiece.x + c) * CELL + 1;
      const gy = (ghostY + r) * CELL + 1;
      ctx.strokeStyle = currentPiece.color;
      ctx.lineWidth   = 1;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.roundRect(gx, gy, CELL - 2, CELL - 2, 3);
      ctx.stroke();
    });
  });
  ctx.restore();
}

function drawFrame() {
  drawBoard();
  if (!currentPiece) return;
  drawGhost();
  drawPiece(currentPiece);
}

function drawNext() {
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  if (!nextPiece) return;

  const s = nextPiece.shape;
  const offsetX = (4 - s[0].length) / 2;
  const offsetY = (4 - s.length) / 2;

  // Temporarily override position for drawing
  const tmp = { ...nextPiece, x: offsetX, y: offsetY };
  drawPiece(tmp, nextCtx, NEXT_CELL, 0, 0);
}

// ── UI Updates ────────────────────────────────────────────────
function updateUI() {
  updateScoreUI();
  updateLevelUI();
  updateLinesUI();
  updateHighscoreUI();
  updateProgressUI();
}

function animateBump(id) {
  const el = document.getElementById(id);
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function updateScoreUI() {
   document.getElementById('score').textContent = score.toLocaleString('pt-BR');
   animateBump('score');
   if (gameState !== 'attract' && score > highscore) {
      highscore = score;
      localStorage.setItem('tetris_hs', highscore);
      updateHighscoreUI();
   }
}

function updateLevelUI() {
  document.getElementById('level').textContent = level;
}

function updateLinesUI() {
  document.getElementById('lines').textContent = linesCleared;
}

function updateHighscoreUI() {
  document.getElementById('highscore').textContent = highscore.toLocaleString('pt-BR');
}

function updateProgressUI() {
  const pct = (linesThisLvl / LINES_PER_LVL) * 100;
  document.getElementById('progressBar').style.width = `${pct}%`;
  document.getElementById('progressText').textContent = `${linesThisLvl} / ${LINES_PER_LVL}`;
}

function updateComboUI() {
  const card = document.getElementById('comboCard');
  const val  = document.getElementById('comboValue');
  if (combo > 1) {
    card.classList.remove('hidden');
    val.textContent = `x${combo}`;
    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => {
      combo = 0;
      card.classList.add('hidden');
    }, 2500);
  } else {
    card.classList.add('hidden');
  }
}

// ── Floating Text ─────────────────────────────────────────────
function showFloatingText(text, cls = '') {
  const el   = document.createElement('div');
  el.className = `float-text ${cls}`;
  el.textContent = text;

  // Position near center of canvas
  const rect = canvas.getBoundingClientRect();
  el.style.left = `${rect.left + rect.width / 2 - 60}px`;
  el.style.top  = `${rect.top  + rect.height / 2 - 20}px`;

  document.getElementById('floatingTexts').appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

// ── Overlay Management ────────────────────────────────────────
function showOverlay(id) {
    const overlays = ['startOverlay', 'pauseOverlay', 'gameOverOverlay', 'attractOverlay'];
    overlays.forEach(oid => {
        document.getElementById(oid).classList.toggle('hidden', oid !== id);
    });
    const gameContainer = document.querySelector('.game-container');
    if (id === 'startOverlay') {
        gameContainer.style.display = 'none';
        startAttractTimer();
    } else {
        gameContainer.style.display = 'flex';
        stopAttractTimer();
    }
}

function hideAllOverlays() {
    const overlays = ['startOverlay', 'pauseOverlay', 'gameOverOverlay', 'attractOverlay'];
    overlays.forEach(oid => {
        document.getElementById(oid).classList.add('hidden');
    });
    const gameContainer = document.querySelector('.game-container');
    gameContainer.style.display = 'flex';
    stopAttractTimer();
}


// ── Game Control ──────────────────────────────────────────────
function startGame() {
  stopAttract();
  stopAttractTimer();
  board        = createBoard();
  score        = 0;
  level        = 1;
  linesCleared = 0;
  linesThisLvl = 0;
  dropDelay    = 800;
  combo        = 0;
  currentPiece = null;
  nextPiece    = null;

  updateUI();
  updateComboUI();
  document.getElementById('comboCard').classList.add('hidden');

  hideAllOverlays();
  gameState = 'playing';

  spawnNext();
  startLoop();
}

function togglePause() {
    if (gameState === 'playing') {
        gameState = 'paused';
        showOverlay('pauseOverlay');
        document.getElementById('pauseIcon').textContent = '▶';
    } else if (gameState === 'paused') {
        gameState = 'playing';
        hideAllOverlays();
        document.getElementById('pauseIcon').textContent = '⏸';
        lastTime = performance.now();
        dropCounter = 0;
        requestAnimationFrame(gameLoop);
    }
}

function triggerGameOver() {
    if (gameState === 'attract') {
        // Board got too full during demo – reset and replay after a pause
        stopAI();
        board = createBoard();
        currentPiece = null;
        nextPiece = null;
        setTimeout(() => { if (gameState === 'attract') { spawnNext(); startAI(); } }, 1800);
        return;
    }
    gameState = 'over';
    playGameOver();
    
    // Check if score qualifies for top 5
    const lb = loadLeaderboard();
    const qualifiesForTop5 = lb.length < 5 || score > (lb[4] || { score: 0 }).score;
    
    if (qualifiesForTop5) {
        // Prompt for nickname (max 10 characters)
        let nickname = '';
        do {
            nickname = prompt('Digite seu nickname (máximo 10 caracteres):');
            if (nickname === null) { // User pressed Cancel
                nickname = ''; // Use empty nickname
                break;
            }
            nickname = nickname.trim();
            if (nickname.length > 10) {
                alert('Nickname deve ter no máximo 10 caracteres. Tente novamente.');
            }
        } while (nickname.length > 10);
        
        addToLeaderboard(score, level, linesCleared, nickname);
    } else {
        addToLeaderboard(score, level, linesCleared);
    }
    
    updateHighscoreUI();
    document.getElementById('finalScore').textContent = score.toLocaleString('pt-BR');
    
    // Instead of showing gameOverOverlay, go directly to start screen
    hideAllOverlays();
    showOverlay('startOverlay');
    collapseBoard();

 }
 
 // ── Mute ─────────────────────────────────────────────────────
function toggleMute() {
  muted = !muted;
  document.getElementById('muteBtn').textContent = muted ? '🔇' : '🔊';
}

// ── Background Particles ──────────────────────────────────────
function createParticles() {
  const container = document.getElementById('bgParticles');
  const colors    = ['#7c3aed', '#06b6d4', '#ec4899', '#10b981', '#f59e0b'];
  for (let i = 0; i < 25; i++) {
    const el       = document.createElement('div');
    el.className   = 'particle';
    const size     = Math.random() * 6 + 2;
    el.style.width  = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left   = `${Math.random() * 100}%`;
    el.style.bottom = `-${size}px`;
    el.style.background = colors[Math.floor(Math.random() * colors.length)];
    el.style.animationDuration  = `${Math.random() * 12 + 8}s`;
    el.style.animationDelay     = `${Math.random() * 15}s`;
    container.appendChild(el);
  }
}

// ── Button Listeners ──────────────────────────────────────────
document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('resumeBtn').addEventListener('click', togglePause);
document.getElementById('restartBtn').addEventListener('click', startGame);
document.getElementById('pauseBtn').addEventListener('click', togglePause);
document.getElementById('restartBtnSide').addEventListener('click', () => {
  if (gameState !== 'idle') startGame();
});
document.getElementById('muteBtn').addEventListener('click', toggleMute);
document.getElementById('menuBtn').addEventListener('click', () => {
  showOverlay('startOverlay');
});
document.getElementById('multiplayerBtn').addEventListener('click', () => {
  alert('Multiplayer mode coming soon!');
});

// Mobile controls
document.getElementById('leftBtn').addEventListener('click', () => {
  if (gameState !== 'playing') return;
  if (!collides(currentPiece, board, -1)) { currentPiece.x--; playMove(); drawFrame(); }
});
document.getElementById('rightBtn').addEventListener('click', () => {
  if (gameState !== 'playing') return;
  if (!collides(currentPiece, board, 1)) { currentPiece.x++; playMove(); drawFrame(); }
});
document.getElementById('downBtn').addEventListener('click', () => {
  if (gameState !== 'playing') return;
  if (!collides(currentPiece, board, 0, 1)) {
    currentPiece.y++;
    score += SOFT_DROP_PTS;
    updateScoreUI();
    drawFrame();
  }
});
document.getElementById('rotateBtn').addEventListener('click', () => {
  if (gameState !== 'playing') return;
  tryRotate();
  drawFrame();
});
document.getElementById('dropBtn').addEventListener('click', () => {
  if (gameState !== 'playing') return;
  hardDrop();
});

// Long press for mobile down button
let downInterval = null;
document.getElementById('downBtn').addEventListener('pointerdown', () => {
  downInterval = setInterval(() => {
    if (gameState !== 'playing') return;
    if (!collides(currentPiece, board, 0, 1)) {
      currentPiece.y++;
      score += SOFT_DROP_PTS;
      updateScoreUI();
      drawFrame();
    }
  }, 80);
});
['pointerup', 'pointerleave'].forEach(ev => {
  document.getElementById('downBtn').addEventListener(ev, () => {
    clearInterval(downInterval);
  });
});

// ── Init ──────────────────────────────────────────────────────
   (function init() {
   createParticles();
   updateHighscoreUI();
   board = createBoard();
   showOverlay('startOverlay');


     // Leaderboard and highscore card listeners
     const highscoreCard = document.getElementById('highscoreCard');
     const scoreCard = document.getElementById('scoreCard');
     const levelCard = document.getElementById('levelCard');
     const linesCard = document.getElementById('linesCard');
     const cards = [highscoreCard, scoreCard, levelCard, linesCard];

     function activateCard(card) {
       cards.forEach(c => c.classList.remove('active-card'));
       card.classList.add('active-card');
     }

     highscoreCard.addEventListener('click', function() {
       if (gameState === 'playing') {
         togglePause(); // pause the game
       }
       leaderboardSort = 'score';
       activateCard(this);
       showLeaderboardOverlay();
     });

     scoreCard.addEventListener('click', function() {
       leaderboardSort = 'score';
       activateCard(this);
       showLeaderboardOverlay();
     });

     levelCard.addEventListener('click', function() {
       leaderboardSort = 'level';
       activateCard(this);
       showLeaderboardOverlay();
     });

     linesCard.addEventListener('click', function() {
       leaderboardSort = 'lines';
       activateCard(this);
       showLeaderboardOverlay();
     });

     // Close leaderboard overlay when clicking on the background
     document.getElementById('leaderboardOverlay').addEventListener('click', function(e) {
       if (e.target === this) {
         hideLeaderboardOverlay();
       }
     });

     // Close button in leaderboard overlay
     document.getElementById('closeLeaderboardBtn').addEventListener('click', function() {
       hideLeaderboardOverlay();
     });

   // Draw empty grid on start
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 0.5;
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath(); ctx.moveTo(0, r * CELL); ctx.lineTo(canvas.width, r * CELL); ctx.stroke();
  }
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath(); ctx.moveTo(c * CELL, 0); ctx.lineTo(c * CELL, canvas.height); ctx.stroke();
  }
})();
