(() => {
  "use strict";

  const canvas = document.querySelector("#game");
  const context = canvas.getContext("2d");
  const screen = document.querySelector("#screen");
  const startButton = document.querySelector("#start-button");
  const restartButton = document.querySelector("#restart-button");
  const keyCount = document.querySelector("#key-count");
  const timer = document.querySelector("#timer");
  const status = document.querySelector("#status");
  const screenIcon = document.querySelector("#screen-icon");
  const screenTitle = document.querySelector("#screen-title");
  const screenMessage = document.querySelector("#screen-message");

  const tileSize = 40;
  const map = [
    "###################",
    "#.....#...........#",
    "#.###.#.#####.###.#",
    "#...#...#...#.....#",
    "###.#####.#.#####.#",
    "#...#.....#.....#.#",
    "#.###.###.###.#.#.#",
    "#.....#...#...#...#",
    "#.#####.#.#####.###",
    "#.......#.........#",
    "#.###.#######.###.#",
    "#.................#",
    "###################"
  ];
  const keys = [
    { x: 15, y: 1, collected: false },
    { x: 1, y: 11, collected: false },
    { x: 17, y: 11, collected: false }
  ];
  const exit = { x: 17, y: 9 };
  const directions = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  const pressed = new Set();
  const touchDirections = new Map();
  let player;
  let monster;
  let phase = "ready";
  let elapsed = 0;
  let lastFrame = 0;
  let pathTimer = 0;
  let monsterTarget = null;
  let animationFrame;

  function isWall(x, y) {
    const column = Math.floor(x / tileSize);
    const row = Math.floor(y / tileSize);
    return !map[row] || map[row][column] !== ".";
  }

  function canOccupy(x, y, radius) {
    return !isWall(x - radius, y - radius)
      && !isWall(x + radius, y - radius)
      && !isWall(x - radius, y + radius)
      && !isWall(x + radius, y + radius);
  }

  function resetGame() {
    player = { x: 1.5 * tileSize, y: 1.5 * tileSize, radius: 10, speed: 155 };
    monster = { x: 9.5 * tileSize, y: 5.5 * tileSize, radius: 13, speed: 76 };
    keys.forEach((key) => { key.collected = false; });
    pressed.clear();
    touchDirections.clear();
    elapsed = 0;
    pathTimer = 0;
    monsterTarget = null;
    keyCount.textContent = "0 / 3";
    timer.textContent = "00:00";
    status.textContent = "鍵を探そう";
    phase = "ready";
    screenIcon.textContent = "👁";
    screenTitle.textContent = "怪物が目を覚ました";
    screenMessage.textContent = "迷路に散らばった鍵を3つ集めて、出口を目指そう。";
    startButton.textContent = "ゲームスタート";
    screen.hidden = false;
    draw();
  }

  function startGame() {
    if (phase === "playing") return;
    if (phase === "won" || phase === "lost") resetGame();
    phase = "playing";
    screen.hidden = true;
    status.textContent = "怪物が追っている！";
    lastFrame = performance.now();
  }

  function endGame(result) {
    phase = result;
    pressed.clear();
    touchDirections.clear();
    screen.hidden = false;
    if (result === "won") {
      screenIcon.textContent = "✦";
      screenTitle.textContent = "脱出成功！";
      screenMessage.textContent = `無事に迷路を抜け出した！ クリアタイム：${formatTime(elapsed)}`;
      status.textContent = "脱出成功";
      startButton.textContent = "もう一度遊ぶ";
    } else {
      screenIcon.textContent = "!";
      screenTitle.textContent = "つかまった！";
      screenMessage.textContent = "怪物に見つかってしまった。もう一度、出口を目指そう。";
      status.textContent = "ゲームオーバー";
      startButton.textContent = "リトライ";
    }
  }

  function formatTime(seconds) {
    const wholeSeconds = Math.floor(seconds);
    const minutes = String(Math.floor(wholeSeconds / 60)).padStart(2, "0");
    const remainder = String(wholeSeconds % 60).padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  function movePlayer(delta) {
    let dx = 0;
    let dy = 0;
    if (pressed.has("left")) dx -= 1;
    if (pressed.has("right")) dx += 1;
    if (pressed.has("up")) dy -= 1;
    if (pressed.has("down")) dy += 1;
    if (dx === 0 && dy === 0) return;

    const magnitude = Math.hypot(dx, dy);
    dx = (dx / magnitude) * player.speed * delta;
    dy = (dy / magnitude) * player.speed * delta;

    if (canOccupy(player.x + dx, player.y, player.radius)) player.x += dx;
    if (canOccupy(player.x, player.y + dy, player.radius)) player.y += dy;
  }

  function findMonsterTarget() {
    const start = {
      x: Math.floor(monster.x / tileSize),
      y: Math.floor(monster.y / tileSize)
    };
    const goal = {
      x: Math.floor(player.x / tileSize),
      y: Math.floor(player.y / tileSize)
    };
    const queue = [start];
    const visited = new Map();
    const keyOf = (point) => `${point.x},${point.y}`;
    visited.set(keyOf(start), null);

    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      if (current.x === goal.x && current.y === goal.y) break;
      for (const direction of Object.values(directions)) {
        const next = { x: current.x + direction.x, y: current.y + direction.y };
        const nextKey = keyOf(next);
        if (isWall((next.x + 0.5) * tileSize, (next.y + 0.5) * tileSize) || visited.has(nextKey)) continue;
        visited.set(nextKey, current);
        queue.push(next);
      }
    }

    let step = goal;
    while (visited.has(keyOf(step)) && visited.get(keyOf(step)) !== null) {
      const previous = visited.get(keyOf(step));
      if (previous.x === start.x && previous.y === start.y) return step;
      step = previous;
    }
    return null;
  }

  function moveMonster(delta) {
    pathTimer -= delta;
    if (pathTimer <= 0) {
      monsterTarget = findMonsterTarget();
      pathTimer = 0.22;
    }
    if (!monsterTarget) return;

    const targetX = (monsterTarget.x + 0.5) * tileSize;
    const targetY = (monsterTarget.y + 0.5) * tileSize;
    const dx = targetX - monster.x;
    const dy = targetY - monster.y;
    const distance = Math.hypot(dx, dy);
    const step = monster.speed * delta;
    if (distance <= step) {
      monster.x = targetX;
      monster.y = targetY;
      monsterTarget = null;
      pathTimer = 0;
    } else if (distance > 0) {
      monster.x += (dx / distance) * step;
      monster.y += (dy / distance) * step;
    }
  }

  function collectKeys() {
    for (const key of keys) {
      if (key.collected) continue;
      const keyX = (key.x + 0.5) * tileSize;
      const keyY = (key.y + 0.5) * tileSize;
      if (Math.hypot(player.x - keyX, player.y - keyY) < 19) {
        key.collected = true;
        const collected = keys.filter((item) => item.collected).length;
        keyCount.textContent = `${collected} / 3`;
        status.textContent = collected === keys.length ? "出口が開いた！" : "鍵を見つけた！";
      }
    }
  }

  function update(delta) {
    elapsed += delta;
    timer.textContent = formatTime(elapsed);
    movePlayer(delta);
    collectKeys();
    moveMonster(delta);

    if (Math.hypot(player.x - monster.x, player.y - monster.y) < player.radius + monster.radius - 3) {
      endGame("lost");
      return;
    }

    if (keys.every((key) => key.collected)) {
      const exitX = (exit.x + 0.5) * tileSize;
      const exitY = (exit.y + 0.5) * tileSize;
      if (Math.hypot(player.x - exitX, player.y - exitY) < 17) endGame("won");
    }
  }

  function drawMaze() {
    context.fillStyle = "#0b1019";
    context.fillRect(0, 0, canvas.width, canvas.height);
    map.forEach((row, y) => {
      [...row].forEach((cell, x) => {
        const px = x * tileSize;
        const py = y * tileSize;
        if (cell === "#") {
          context.fillStyle = "#283044";
          context.fillRect(px, py, tileSize, tileSize);
          context.fillStyle = "#30394e";
          context.fillRect(px + 2, py + 2, tileSize - 4, 3);
          context.fillStyle = "#20283a";
          context.fillRect(px + 2, py + tileSize - 4, tileSize - 4, 2);
        } else {
          context.fillStyle = (x + y) % 2 === 0 ? "#111925" : "#121b27";
          context.fillRect(px, py, tileSize, tileSize);
          context.strokeStyle = "rgb(255 255 255 / 3%)";
          context.strokeRect(px, py, tileSize, tileSize);
        }
      });
    });

    const exitX = (exit.x + 0.5) * tileSize;
    const exitY = (exit.y + 0.5) * tileSize;
    const unlocked = keys.every((key) => key.collected);
    context.fillStyle = unlocked ? "#43c997" : "#555c6a";
    context.shadowColor = unlocked ? "#43c997" : "transparent";
    context.shadowBlur = unlocked ? 18 : 0;
    context.fillRect(exitX - 11, exitY - 15, 22, 30);
    context.shadowBlur = 0;
    context.fillStyle = "#10131d";
    context.fillRect(exitX - 6, exitY - 10, 12, 25);
    context.fillStyle = unlocked ? "#baf8df" : "#a8acb4";
    context.beginPath();
    context.arc(exitX + 3, exitY + 1, 1.5, 0, Math.PI * 2);
    context.fill();

    for (const key of keys) {
      if (key.collected) continue;
      const x = (key.x + 0.5) * tileSize;
      const y = (key.y + 0.5) * tileSize;
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.shadowColor = "#f4c96b";
      context.shadowBlur = 14;
      context.fillStyle = "#f4c96b";
      context.fillRect(-6, -6, 12, 12);
      context.restore();
      context.fillStyle = "#f4c96b";
      context.beginPath();
      context.arc(x + 8, y + 8, 3, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCharacter(x, y, radius, fill, isMonster) {
    context.save();
    context.shadowColor = fill;
    context.shadowBlur = isMonster ? 14 : 9;
    context.fillStyle = fill;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;

    if (isMonster) {
      context.fillStyle = "#fff1df";
      context.beginPath();
      context.ellipse(x - 5, y - 2, 2.5, 4, 0, 0, Math.PI * 2);
      context.ellipse(x + 5, y - 2, 2.5, 4, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#281923";
      context.beginPath();
      context.arc(x - 5, y - 2, 1, 0, Math.PI * 2);
      context.arc(x + 5, y - 2, 1, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = "#15221d";
      context.beginPath();
      context.arc(x + 3, y - 2, 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawDarkness() {
    const light = context.createRadialGradient(player.x, player.y, 36, player.x, player.y, 180);
    light.addColorStop(0, "rgb(0 0 0 / 0%)");
    light.addColorStop(0.65, "rgb(0 0 0 / 10%)");
    light.addColorStop(1, "rgb(0 0 0 / 78%)");
    context.fillStyle = light;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    drawMaze();
    drawCharacter(monster.x, monster.y, monster.radius, "#bd5364", true);
    drawCharacter(player.x, player.y, player.radius, "#8bd5ad", false);
    drawDarkness();
  }

  function frame(now) {
    const delta = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    if (phase === "playing") update(delta);
    draw();
    animationFrame = requestAnimationFrame(frame);
  }

  function directionForKey(key) {
    switch (key.toLowerCase()) {
      case "arrowup":
      case "w": return "up";
      case "arrowdown":
      case "s": return "down";
      case "arrowleft":
      case "a": return "left";
      case "arrowright":
      case "d": return "right";
      default: return null;
    }
  }

  document.addEventListener("keydown", (event) => {
    const direction = directionForKey(event.key);
    if (!direction) return;
    event.preventDefault();
    if (phase === "ready") startGame();
    pressed.add(direction);
  });

  document.addEventListener("keyup", (event) => {
    const direction = directionForKey(event.key);
    if (direction) pressed.delete(direction);
  });

  window.addEventListener("blur", () => pressed.clear());
  startButton.addEventListener("click", startGame);
  restartButton.addEventListener("click", resetGame);

  document.querySelectorAll("[data-direction]").forEach((button) => {
    const direction = button.dataset.direction;
    const release = (event) => {
      event.preventDefault();
      pressed.delete(touchDirections.get(event.pointerId));
      touchDirections.delete(event.pointerId);
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      if (phase === "ready") startGame();
      pressed.add(direction);
      touchDirections.set(event.pointerId, direction);
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });

  resetGame();
  cancelAnimationFrame(animationFrame);
  animationFrame = requestAnimationFrame(frame);
})();