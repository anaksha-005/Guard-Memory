
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelText = document.getElementById("level");
const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const alertText = document.getElementById("alert");
const keysText = document.getElementById("keys");

const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");
const startBtn = document.getElementById("startBtn");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

let level = 1;
let score = 1;
let timeLeft = 120;
let running = false;
let gameEnded = false;
let lastTime = 0;

let message = "";
let messageTimer = 0;
let flashTimer = 0;
let alertLevel = 0;

const keys = {};

const player = {
  x: 65,
  y: 465,
  radius: 12,
  speed: 185,
  hidden: false
};

let guards = [];
let obstacles = [];
let cards = [];

let exit = { x: 830, y: 55, w: 42, h: 55 };
let collected = 0;
let requiredCards = 1;

const layouts = {
  1: {
    obstacles: [
      { x: 190, y: 90, w: 100, h: 65 },
      { x: 400, y: 200, w: 100, h: 65 },
      { x: 640, y: 370, w: 110, h: 65 },
      { x: 300, y: 390, w: 75, h: 65 }
    ],
    cards: [{ x: 760, y: 455 }],
    guards: [
      {
        x: 450, y: 85, speed: 85,
        patrol: [
          { x: 450, y: 85 },
          { x: 720, y: 85 },
          { x: 720, y: 260 },
          { x: 450, y: 260 }
        ]
      }
    ]
  },

  2: {
    obstacles: [
      { x: 160, y: 100, w: 100, h: 70 },
      { x: 350, y: 100, w: 100, h: 70 },
      { x: 550, y: 100, w: 100, h: 70 },
      { x: 230, y: 350, w: 110, h: 70 },
      { x: 480, y: 350, w: 110, h: 70 },
      { x: 700, y: 350, w: 100, h: 70 }
    ],
    cards: [
      { x: 80, y: 65 },
      { x: 800, y: 470 }
    ],
    guards: [
      {
        x: 420, y: 65, speed: 105,
        patrol: [
          { x: 420, y: 65 },
          { x: 820, y: 65 },
          { x: 820, y: 280 },
          { x: 420, y: 280 }
        ]
      },
      {
        x: 750, y: 260, speed: 95,
        patrol: [
          { x: 750, y: 260 },
          { x: 150, y: 260 },
          { x: 150, y: 480 },
          { x: 750, y: 480 }
        ]
      }
    ]
  }
};

// MESSAGE SYSTEM

function showMessage(text, duration = 2.5) {
  message = text;
  messageTimer = duration;
}

// BASIC HELPERS

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function loadLevel(number) {
  level = number;

  const data = layouts[level];

  player.x = 65;
  player.y = 465;
  player.hidden = false;

  obstacles = data.obstacles.map(o => ({ ...o }));
  cards = data.cards.map(c => ({ ...c, collected: false }));

  requiredCards = cards.length;
  collected = 0;

  guards = data.guards.map(g => ({
    x: g.x,
    y: g.y,
    speed: g.speed,
    patrol: g.patrol,
    waypoint: 1,
    direction: 0,
    state: "patrol",
    target: null,
    searchTime: 0,
    seesPlayer: false,
    wasSeeingPlayer: false
  }));

  exit = { x: 830, y: 55, w: 42, h: 55 };

  levelText.textContent = level;
  keysText.textContent = `0/${requiredCards}`;
  alertText.textContent = "SAFE";
  alertText.style.color = "#7ee7a0";
}

// COLLISION AND HIDING

function collides(x, y, radius) {
  if (
    x - radius < 12 ||
    x + radius > WIDTH - 12 ||
    y - radius < 12 ||
    y + radius > HEIGHT - 12
  ) return true;

  return obstacles.some(o =>
    x + radius > o.x &&
    x - radius < o.x + o.w &&
    y + radius > o.y &&
    y - radius < o.y + o.h
  );
}

function nearCover() {
  return obstacles.some(o => {
    const closestX = Math.max(o.x, Math.min(player.x, o.x + o.w));
    const closestY = Math.max(o.y, Math.min(player.y, o.y + o.h));

    return Math.hypot(
      player.x - closestX,
      player.y - closestY
    ) < 45;
  });
}

function toggleHide() {
  if (!running) return;

  if (player.hidden) {
    player.hidden = false;
    showMessage("You left your hiding spot!");
  } else if (nearCover()) {
    player.hidden = true;
    showMessage("HIDDEN! Guards cannot see you!", 3);
  } else {
    showMessage("Move closer to a crate to hide!");
  }
}

// GUARD DETECTION

function canSeePlayer(guard) {
  if (player.hidden) return false;

  const dx = player.x - guard.x;
  const dy = player.y - guard.y;

  const dist = Math.hypot(dx, dy);

  if (dist > 190) return false;

  const angle = Math.atan2(dy, dx);

  const difference = Math.atan2(
    Math.sin(angle - guard.direction),
    Math.cos(angle - guard.direction)
  );

  return Math.abs(difference) < 0.65;
}

function moveGuard(guard, target, dt, speed) {
  const dx = target.x - guard.x;
  const dy = target.y - guard.y;

  const dist = Math.hypot(dx, dy);

  if (dist < 4) return true;

  guard.direction = Math.atan2(dy, dx);

  const step = Math.min(dist, speed * dt);

  guard.x += (dx / dist) * step;
  guard.y += (dy / dist) * step;

  return false;
}

function updateGuard(guard, dt) {
  const seesPlayer = canSeePlayer(guard);

  if (seesPlayer) {
    if (!guard.wasSeeingPlayer) {
      showMessage("WARNING! A GUARD HAS SPOTTED YOU!", 3);
      flashTimer = 0.45;
      alertLevel = Math.min(100, alertLevel + 35);
    }

    guard.state = "investigate";
    guard.target = { x: player.x, y: player.y };
    guard.searchTime = 3;
  }

  guard.wasSeeingPlayer = seesPlayer;
  guard.seesPlayer = seesPlayer;

  if (guard.state === "patrol") {
    const target = guard.patrol[guard.waypoint];

    if (moveGuard(guard, target, dt, guard.speed)) {
      guard.waypoint =
        (guard.waypoint + 1) % guard.patrol.length;
    }
  } else if (guard.target) {
    const arrived = moveGuard(
      guard,
      guard.target,
      dt,
      guard.speed * 1.35
    );

    if (arrived && !seesPlayer) {
      guard.searchTime -= dt;

      if (guard.searchTime <= 0) {
        guard.state = "patrol";
        guard.target = null;
        showMessage("Guard returned to patrol.");
      }
    }
  }

  if (!player.hidden && distance(player, guard) < 23) {
    endGame(false, "A guard caught you! Your mission has failed.");
  }
}

// PLAYER MOVEMENT

function updatePlayer(dt) {
  let dx = 0;
  let dy = 0;

  if (keys["arrowleft"] || keys["a"]) dx--;
  if (keys["arrowright"] || keys["d"]) dx++;
  if (keys["arrowup"] || keys["w"]) dy--;
  if (keys["arrowdown"] || keys["s"]) dy++;

  if (player.hidden) return;

  if (dx !== 0 || dy !== 0) {
    const length = Math.hypot(dx, dy);

    dx /= length;
    dy /= length;

    const nextX = player.x + dx * player.speed * dt;
    const nextY = player.y + dy * player.speed * dt;

    if (!collides(nextX, player.y, player.radius)) {
      player.x = nextX;
    }

    if (!collides(player.x, nextY, player.radius)) {
      player.y = nextY;
    }
  }
}

// ACCESS CARDS AND EXIT

function collectCards() {
  cards.forEach(card => {
    if (!card.collected && distance(player, card) < 25) {
      card.collected = true;
      collected++;

      score += 250;
      scoreText.textContent = score;
      keysText.textContent = `${collected}/${requiredCards}`;

      showMessage("ACCESS CARD COLLECTED! +250 POINTS");
    }
  });
}

function checkExit() {
  const inside =
    player.x > exit.x - 10 &&
    player.x < exit.x + exit.w + 10 &&
    player.y > exit.y - 10 &&
    player.y < exit.y + exit.h + 10;

  if (!inside) return;

  if (collected < requiredCards) {
    showMessage("Collect all access cards first!");
    return;
  }

  if (level === 1) {
    score += Math.max(0, Math.floor(timeLeft * 5));
    scoreText.textContent = score;

    loadLevel(2);
    showMessage("LEVEL 2! SECURITY CHALLENGE!", 4);
  } else {
    score += Math.max(0, Math.floor(timeLeft * 10));
    scoreText.textContent = score;

    endGame(
      true,
      "Mission accomplished! You escaped the facility."
    );
  }
}

// GAME END

function endGame(won, text) {
  if (gameEnded) return;

  running = false;
  gameEnded = true;

  overlay.classList.remove("hidden");

  overlayTitle.textContent = won
    ? "MISSION COMPLETE"
    : "MISSION FAILED";

  overlayMessage.textContent =
    `${text} Final score: ${score}`;

  startBtn.textContent = "PLAY AGAIN";
}

// GAME UPDATE

function update(dt) {
  if (messageTimer > 0) {
    messageTimer -= dt;

    if (messageTimer <= 0) {
      message = "";
    }
  }

  if (flashTimer > 0) {
    flashTimer -= dt;
  }

  timeLeft -= dt;

  if (timeLeft <= 0) {
    timeLeft = 0;
    timerText.textContent = "0";

    endGame(
      false,
      "Time ran out! The facility has been locked."
    );

    return;
  }

  updatePlayer(dt);

  guards.forEach(guard => updateGuard(guard, dt));

  if (gameEnded) return;

  collectCards();
  checkExit();

  timerText.textContent = Math.ceil(timeLeft);

  const spotted = guards.some(g => g.seesPlayer);

  alertText.textContent = player.hidden
    ? "HIDDEN"
    : spotted ? "DETECTED" : "SAFE";

  alertText.style.color = player.hidden
    ? "#7ee7a0"
    : spotted ? "#ff6969" : "#7ee7a0";
}

// DRAWING

function drawFloor() {
  ctx.fillStyle = "#17252d";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = "rgba(150,180,190,0.08)";
  ctx.lineWidth = 1;

  for (let x = 0; x < WIDTH; x += 45) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }

  for (let y = 0; y < HEIGHT; y += 45) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#607580";
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, WIDTH - 20, HEIGHT - 20);
}

function drawObstacles() {
  obstacles.forEach(o => {
    ctx.fillStyle = "#76543b";
    ctx.fillRect(o.x, o.y, o.w, o.h);

    ctx.strokeStyle = "#c0925c";
    ctx.lineWidth = 3;
    ctx.strokeRect(o.x, o.y, o.w, o.h);

    ctx.fillStyle = "#b68a55";
    ctx.font = "12px Arial";
    ctx.textAlign = "center";
    ctx.fillText(
      "CRATE",
      o.x + o.w / 2,
      o.y + o.h / 2 + 4
    );
  });
}

function drawExit() {
  ctx.fillStyle =
    collected === requiredCards ? "#24bd76" : "#754d48";

  ctx.fillRect(exit.x, exit.y, exit.w, exit.h);

  ctx.strokeStyle = "#d4e5d7";
  ctx.lineWidth = 3;
  ctx.strokeRect(exit.x, exit.y, exit.w, exit.h);

  ctx.fillStyle = "white";
  ctx.font = "12px Arial";
  ctx.textAlign = "center";

  ctx.fillText(
    "EXIT",
    exit.x + exit.w / 2,
    exit.y + 32
  );
}

function drawCards() {
  cards.forEach(card => {
    if (card.collected) return;

    ctx.save();

    ctx.shadowColor = "#f5c84b";
    ctx.shadowBlur = 14;

    ctx.fillStyle = "#f5c84b";
    ctx.fillRect(card.x - 9, card.y - 6, 18, 12);

    ctx.restore();

    ctx.strokeStyle = "#fff0a0";
    ctx.strokeRect(card.x - 9, card.y - 6, 18, 12);
  });
}

function drawGuardVision(guard) {
  ctx.save();

  ctx.translate(guard.x, guard.y);
  ctx.rotate(guard.direction);

  ctx.fillStyle = guard.seesPlayer
    ? "rgba(255,55,55,0.32)"
    : "rgba(255,195,70,0.15)";

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 190, -0.65, 0.65);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawGuards() {
  guards.forEach(guard => {
    drawGuardVision(guard);

    ctx.fillStyle = guard.seesPlayer
      ? "#ff4444"
      : "#e3a34b";

    ctx.beginPath();
    ctx.arc(guard.x, guard.y, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#17232c";

    ctx.beginPath();
    ctx.arc(
      guard.x + Math.cos(guard.direction) * 5,
      guard.y + Math.sin(guard.direction) * 5,
      4,
      0,
      Math.PI * 2
    );

    ctx.fill();

    if (guard.state === "investigate") {
      ctx.fillStyle = "#ffcf52";
      ctx.font = "bold 15px Arial";
      ctx.textAlign = "center";

      ctx.fillText("!", guard.x, guard.y - 23);
    }
  });
}

function drawPlayer() {
  ctx.save();

  if (player.hidden) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#55c98c";
  } else {
    ctx.fillStyle = "#4cb8ff";
  }

  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#e7f5ff";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  if (player.hidden) {
    ctx.fillStyle = "#a9ffd0";
    ctx.font = "bold 12px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
      "HIDDEN",
      player.x,
      player.y - 20
    );
  }
}

// MESSAGE BOX

function drawMessage() {
  if (!message || messageTimer <= 0) return;

  ctx.save();

  ctx.font = "bold 14px Arial";
  ctx.textAlign = "center";

  const textWidth = ctx.measureText(message).width;
  const boxWidth = Math.min(
    WIDTH - 30,
    Math.max(320, textWidth + 35)
  );

  const boxX = (WIDTH - boxWidth) / 2;
  const boxY = HEIGHT - 48;

  ctx.fillStyle = "rgba(0,0,0,0.88)";
  ctx.fillRect(boxX, boxY, boxWidth, 34);

  ctx.strokeStyle = "#f5c84b";
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxWidth, 34);

  ctx.fillStyle = "#ffffff";

  ctx.fillText(
    message,
    WIDTH / 2,
    boxY + 22
  );

  ctx.restore();
}

// RED SECURITY ALERT EFFECT

function drawAlertEffect() {
  if (flashTimer <= 0) return;

  ctx.save();

  ctx.fillStyle = `rgba(255, 0, 0, ${flashTimer * 0.35})`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.restore();
}

// MAIN DRAW

function draw() {
  drawFloor();
  drawExit();
  drawObstacles();
  drawCards();
  drawGuards();
  drawPlayer();
  drawMessage();
  drawAlertEffect();
}

// GAME LOOP

function gameLoop(timestamp) {
  const dt = Math.min(
    (timestamp - lastTime) / 1000 || 0,
    0.05
  );

  lastTime = timestamp;

  if (running) {
    update(dt);
  }

  draw();

  requestAnimationFrame(gameLoop);
}

// START AND RESTART

function startGame() {
  level = 1;
  score = 0;
  timeLeft = 120;

  gameEnded = false;
  alertLevel = 0;
  flashTimer = 0;

  showMessage(
    "Find the access card and reach the exit!",
    4
  );

  scoreText.textContent = score;
  timerText.textContent = timeLeft;

  loadLevel(1);

  running = true;

  overlay.classList.add("hidden");
  startBtn.textContent = "START GAME";
}

function restartGame() {
  if (running || gameEnded) {
    startGame();
  }
}

// KEYBOARD CONTROLS

window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();

  if (
    ["arrowup", "arrowdown", "arrowleft", "arrowright", " "]
      .includes(key)
  ) {
    event.preventDefault();
  }

  keys[key] = true;

  if (!event.repeat && key === " ") {
    toggleHide();
  }

  if (!event.repeat && key === "r") {
    restartGame();
  }
});

window.addEventListener("keyup", event => {
  keys[event.key.toLowerCase()] = false;
});

// BUTTON EVENTS

startBtn.addEventListener("click", startGame);

document
  .getElementById("restartBtn")
  .addEventListener("click", restartGame);

// INITIALIZE

loadLevel(1);
draw();
requestAnimationFrame(gameLoop);
