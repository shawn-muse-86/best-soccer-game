// WoWo Cup — Mini Soccer. Original code, no external assets, plays fully offline.
// Blue (you) attacks right, Red (AI) attacks left. 5v5, 2-minute match.
(function () {
  "use strict";
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var W = canvas.width, H = canvas.height;
  var PITCH = { x: 48, y: 48, w: W - 96, h: H - 96 };
  var GOAL_HALF = 78;                 // goal mouth half-height
  var CY = H / 2;
  var MATCH_LEN = 120;                 // seconds
  var FRICTION = 0.985, BALL_R = 9, PLAYER_R = 15;

  var scoreBlueEl = document.getElementById("score-blue");
  var scoreRedEl = document.getElementById("score-red");
  var clockEl = document.getElementById("clock");
  var statusEl = document.getElementById("status");
  var bannerEl = document.getElementById("banner");
  var overlayEl = document.getElementById("overlay");
  var startBtn = document.getElementById("start-btn");

  var state = "ready";                 // ready | playing | goal | paused | fulltime
  var score = { blue: 0, red: 0 };
  var timeLeft = MATCH_LEN;
  var goalTimer = 0, bannerTimer = 0;
  var keys = {};
  var clickTarget = null;
  var activeIdx = 3;                   // blue outfield player under your control
  var lastTs = 0;

  // --- audio: tiny synthesized blips, no audio files ---
  var audioCtx = null;
  function beep(freq, dur, type, vol) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      g.gain.value = vol || 0.08;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.12));
      o.stop(audioCtx.currentTime + (dur || 0.12));
    } catch (e) { /* audio unavailable: game still plays */ }
  }

  function formation(team) {
    // team: "blue" attacks right (defends left), "red" attacks left.
    var dir = team === "blue" ? 1 : -1;
    var gx = team === "blue" ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
    var spots = [
      { x: gx, y: CY, role: "GK" },
      { x: PITCH.x + PITCH.w / 2 - dir * 250, y: CY - 130, role: "DF" },
      { x: PITCH.x + PITCH.w / 2 - dir * 250, y: CY + 130, role: "DF" },
      { x: PITCH.x + PITCH.w / 2 - dir * 90, y: CY - 70, role: "FW" },
      { x: PITCH.x + PITCH.w / 2 - dir * 90, y: CY + 70, role: "FW" },
    ];
    return spots.map(function (s, i) {
      return { x: s.x, y: s.y, vx: 0, vy: 0, hx: s.x, hy: s.y, role: s.role, team: team, num: i + 1, speed: s.role === "GK" ? 200 : 235, kickCd: 0 };
    });
  }

  var blue = formation("blue");
  var red = formation("red");
  var ball = { x: W / 2, y: CY, vx: 0, vy: 0 };

  function resetPositions(kickoffTeam) {
    blue = formation("blue"); red = formation("red");
    ball = { x: W / 2, y: CY, vx: 0, vy: 0 };
    activeIdx = 3; clickTarget = null;
    if (kickoffTeam === "blue") { blue[4].x = W / 2 - 40; blue[4].y = CY; }
    if (kickoffTeam === "red") { red[4].x = W / 2 + 40; red[4].y = CY; }
  }

  function showBanner(text, ms) {
    bannerEl.textContent = text; bannerEl.classList.remove("hidden");
    bannerTimer = ms / 1000;
  }
  function hideBanner() { bannerEl.classList.add("hidden"); bannerTimer = 0; }

  function fmtClock(s) {
    s = Math.max(0, Math.ceil(s));
    return "0" + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function renderScore() {
    scoreBlueEl.textContent = score.blue;
    scoreRedEl.textContent = score.red;
    clockEl.textContent = fmtClock(timeLeft);
  }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function nearestBlueToBall() {
    var best = 0, bd = Infinity;
    blue.forEach(function (p, i) {
      if (p.role === "GK") return;
      var d = dist(p, ball);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  function kick(p, power, tx, ty) {
    var dx = tx - ball.x, dy = ty - ball.y, d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * power; ball.vy = (dy / d) * power;
    p.kickCd = 0.35;
    beep(220, 0.08, "square", 0.05);
  }

  // Move a player toward (tx,ty), capped at its speed. Returns true if moving.
  function steer(p, tx, ty, dt, speedMul) {
    var dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return false; }
    var sp = p.speed * (speedMul || 1);
    p.vx = (dx / d) * sp; p.vy = (dy / d) * sp;
    p.x += p.vx * dt; p.y += p.vy * dt;
    return true;
  }

  function clampPlayer(p) {
    p.x = Math.max(PITCH.x + PLAYER_R, Math.min(PITCH.x + PITCH.w - PLAYER_R, p.x));
    p.y = Math.max(PITCH.y + PLAYER_R, Math.min(PITCH.y + PITCH.h - PLAYER_R, p.y));
  }

  function updatePlayer(p, dt) {
    if (p.kickCd > 0) p.kickCd -= dt;
    // Ball contact: dribble it along, or shoot on Space (blue active player only).
    var d = dist(p, ball);
    if (d < PLAYER_R + BALL_R + 2 && p.kickCd <= 0) {
      if (p.team === "blue" && p === blue[activeIdx] && keys[" "]) {
        var goalY = CY + (p.y - CY) * 0.35;   // aim slightly toward the far corner
        kick(p, 620, PITCH.x + PITCH.w + 60, goalY);
        statusEl.textContent = "Shot! Blue shoots at the Red goal.";
      } else {
        // Soft push: dribble.
        var dx = ball.x - p.x, dy = ball.y - p.y, dd = Math.hypot(dx, dy) || 1;
        ball.vx += (dx / dd) * 260 * dt * 60 * 0.16;
        ball.vy += (dy / dd) * 260 * dt * 60 * 0.16;
        var bs = Math.hypot(ball.vx, ball.vy), cap = 420;
        if (bs > cap) { ball.vx *= cap / bs; ball.vy *= cap / bs; }
      }
    }
    clampPlayer(p);
  }

  function aiMove(p, dt) {
    var attackX = p.team === "red" ? PITCH.x : PITCH.x + PITCH.w;
    var defendX = p.team === "red" ? PITCH.x + PITCH.w : PITCH.x;
    if (p.role === "GK") {
      // Stay on the goal line, track the ball's height.
      var gx = p.team === "red" ? PITCH.x + PITCH.w - 26 : PITCH.x + 26;
      var ty = CY + Math.max(-GOAL_HALF + 10, Math.min(GOAL_HALF - 10, (ball.y - CY) * 0.55));
      steer(p, gx, ty, dt, 0.9);
      if (dist(p, ball) < PLAYER_R + BALL_R + 6 && p.kickCd <= 0) {
        kick(p, 520, attackX, CY + (Math.random() * 160 - 80)); // clear it upfield
      }
      return;
    }
    var dBall = dist(p, ball);
    var closest = red.concat(blue).filter(function (q) { return q.team === p.team && q.role !== "GK"; })
      .every(function (q) { return q === p || dist(q, ball) >= dBall; });
    if (p.team === "red" && closest && dBall < 420) {
      steer(p, ball.x, ball.y, dt, 1);           // chase and tackle
      if (dBall < PLAYER_R + BALL_R + 2 && p.kickCd <= 0 && Math.random() < 0.25) {
        kick(p, 540, PITCH.x, CY + (Math.random() * 120 - 60)); // shoot at Blue's goal
      }
    } else if (p.team === "red") {
      // Hold shape, drift toward the ball's side of the pitch.
      steer(p, p.hx + (ball.x - W / 2) * 0.25, p.hy + (ball.y - CY) * 0.3, dt, 0.55);
    } else {
      // Blue teammates without the ball: make runs / hold shape.
      var me = p === blue[activeIdx];
      if (!me) steer(p, p.hx + (ball.x - W / 2) * 0.3, p.hy + (ball.y - CY) * 0.3, dt, 0.6);
    }
    void defendX;
  }

  function update(dt) {
    if (state !== "playing") return;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; fullTime(); return; }

    // --- your controlled player ---
    var me = blue[activeIdx];
    var mx = 0, my = 0;
    if (keys["arrowup"] || keys["w"]) my -= 1;
    if (keys["arrowdown"] || keys["s"]) my += 1;
    if (keys["arrowleft"] || keys["a"]) mx -= 1;
    if (keys["arrowright"] || keys["d"]) mx += 1;
    if (mx || my) {
      var ml = Math.hypot(mx, my);
      me.x += (mx / ml) * me.speed * dt; me.y += (my / ml) * me.speed * dt;
      clickTarget = null;
    } else if (clickTarget) {
      steer(me, clickTarget.x, clickTarget.y, dt, 1);
    } else {
      me.vx *= 0.8; me.vy *= 0.8;
    }

    blue.forEach(function (p) { if (p !== me) aiMove(p, dt); });
    red.forEach(function (p) { aiMove(p, dt); });
    blue.concat(red).forEach(function (p) { updatePlayer(p, dt); });

    // Auto-switch control to the blue outfield player nearest the ball when it gets loose.
    if (dist(me, ball) > 260 && dist(blue[nearestBlueToBall()], ball) < dist(me, ball) - 60) {
      activeIdx = nearestBlueToBall();
    }

    // --- ball physics ---
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    ball.vx *= FRICTION; ball.vy *= FRICTION;
    var inMouth = Math.abs(ball.y - CY) < GOAL_HALF - BALL_R;
    if (ball.y < PITCH.y + BALL_R) { ball.y = PITCH.y + BALL_R; ball.vy = Math.abs(ball.vy) * 0.7; }
    if (ball.y > PITCH.y + PITCH.h - BALL_R) { ball.y = PITCH.y + PITCH.h - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.7; }
    if (ball.x < PITCH.x + BALL_R && !inMouth) { ball.x = PITCH.x + BALL_R; ball.vx = Math.abs(ball.vx) * 0.7; }
    if (ball.x > PITCH.x + PITCH.w - BALL_R && !inMouth) { ball.x = PITCH.x + PITCH.w - BALL_R; ball.vx = -Math.abs(ball.vx) * 0.7; }

    // --- goals ---
    if (ball.x < PITCH.x - 6 && inMouth) return onGoal("red");
    if (ball.x > PITCH.x + PITCH.w + 6 && inMouth) return onGoal("blue");
    renderScore();
  }

  function onGoal(team) {
    score[team] += 1; renderScore();
    state = "goal"; goalTimer = 1.8;
    showBanner(team === "blue" ? "GOAL! 🔵" : "GOAL! 🔴", 1800);
    beep(523, 0.25, "sine", 0.12); setTimeout(function () { beep(659, 0.3, "sine", 0.12); }, 160);
    statusEl.textContent = (team === "blue" ? "Blue scores!" : "Red scores!") + "  " + score.blue + " – " + score.red;
  }

  function fullTime() {
    state = "fulltime"; renderScore(); hideBanner();
    beep(392, 0.4, "sine", 0.1);
    var result = score.blue > score.red ? "🔵 Blue wins the WoWo Cup!" :
      score.red > score.blue ? "🔴 Red wins it — rematch?" : "🤝 A draw — honours shared.";
    overlayEl.innerHTML = "<h2>Full time</h2><p style='font-size:28px'><b>" + score.blue + " – " + score.red + "</b></p><p>" + result + "</p><p>Press <b>R</b> to play again.</p><button id='start-btn'>Play again</button>";
    overlayEl.classList.remove("hidden");
    document.getElementById("start-btn").addEventListener("click", restart);
    statusEl.textContent = "Full time: " + score.blue + " – " + score.red;
  }

  function kickOff() {
    score = { blue: 0, red: 0 }; timeLeft = MATCH_LEN;
    resetPositions("blue");
    state = "playing"; hideBanner();
    overlayEl.classList.add("hidden");
    renderScore();
    statusEl.textContent = "Match on! Blue attacks →";
    beep(440, 0.15, "sine", 0.1);
  }
  function restart() { kickOff(); }

  // --- drawing ---
  function drawPitch() {
    ctx.fillStyle = "#2e8b57"; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 8; i++) {
      if (i % 2) { ctx.fillStyle = "#2a814f"; ctx.fillRect(PITCH.x + (i * PITCH.w) / 8, PITCH.y, PITCH.w / 8, PITCH.h); }
    }
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath(); ctx.moveTo(W / 2, PITCH.y); ctx.lineTo(W / 2, PITCH.y + PITCH.h); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, CY, 70, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, CY, 5, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
    // penalty boxes
    ctx.strokeRect(PITCH.x, CY - 130, 110, 260);
    ctx.strokeRect(PITCH.x + PITCH.w - 110, CY - 130, 110, 260);
    // goals
    ctx.fillStyle = "#fff";
    ctx.fillRect(PITCH.x - 16, CY - GOAL_HALF, 16, GOAL_HALF * 2);
    ctx.fillRect(PITCH.x + PITCH.w, CY - GOAL_HALF, 16, GOAL_HALF * 2);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.strokeRect(PITCH.x - 16, CY - GOAL_HALF, 16, GOAL_HALF * 2);
    ctx.strokeRect(PITCH.x + PITCH.w, CY - GOAL_HALF, 16, GOAL_HALF * 2);
  }

  function drawPlayer(p) {
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
    ctx.fillStyle = p.team === "blue" ? "#2f6df6" : "#e23b2e"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    if (p.team === "blue" && p === blue[activeIdx] && state === "playing") {
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 6, 0, Math.PI * 2);
      ctx.lineWidth = 3; ctx.strokeStyle = "#ffd94d"; ctx.stroke();
    }
    ctx.fillStyle = "#fff"; ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    if (p.role === "GK") { ctx.font = "10px system-ui, sans-serif"; ctx.fillText("GK", p.x, p.y + PLAYER_R + 10); }
  }

  function draw() {
    drawPitch();
    blue.concat(red).forEach(drawPlayer);
    ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = "#fff"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "#222"; ctx.stroke();
    ctx.beginPath(); ctx.arc(ball.x - 3, ball.y - 3, 2.5, 0, Math.PI * 2); ctx.fillStyle = "#222"; ctx.fill();
    if (state === "ready") renderScore();
  }

  function loop(ts) {
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (state === "goal") {
      goalTimer -= dt;
      ball.vx *= 0.9; ball.vy *= 0.9; ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) hideBanner(); }
      if (goalTimer <= 0) { resetPositions(score.blue > score.red ? "red" : "blue"); state = "playing"; }
    } else if (state === "playing") {
      update(dt);
    }
    draw();
    requestAnimationFrame(loop);
  }

  // --- input ---
  window.addEventListener("keydown", function (e) {
    var k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) >= 0) e.preventDefault();
    keys[k] = true;
    if (k === "enter" && (state === "ready" || state === "fulltime")) kickOff();
    if (k === "p" && state === "playing") { state = "paused"; statusEl.textContent = "Paused — press P to resume."; showBanner("PAUSED", 60000); }
    else if (k === "p" && state === "paused") { state = "playing"; hideBanner(); statusEl.textContent = "Match on!"; }
    if (k === "r" && (state === "fulltime" || state === "playing" || state === "paused")) restart();
    if (k === "tab" && state === "playing") {
      e.preventDefault();
      var order = [0, 1, 2, 3, 4].filter(function (i) { return blue[i].role !== "GK"; });
      activeIdx = order[(order.indexOf(activeIdx) + 1) % order.length];
      clickTarget = null;
    }
  });
  window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener("click", function (e) {
    if (state !== "playing") return;
    var r = canvas.getBoundingClientRect();
    clickTarget = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  });
  startBtn.addEventListener("click", kickOff);

  renderScore();
  resetPositions("blue");
  requestAnimationFrame(loop);
})();
