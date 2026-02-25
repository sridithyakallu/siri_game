// === Flappy Girl Game Engine ===
(function () {
    'use strict';

    // --- DOM Elements ---
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const scoreDisplay = document.getElementById('score-display');
    const currentScoreEl = document.getElementById('current-score');
    const startScreen = document.getElementById('start-screen');
    const gameoverScreen = document.getElementById('gameover-screen');
    const finalScoreEl = document.getElementById('final-score');
    const bestScoreEl = document.getElementById('best-score');
    const startBtn = document.getElementById('start-btn');
    const restartBtn = document.getElementById('restart-btn');

    // --- Canvas Size ---
    const W = canvas.width;
    const H = canvas.height;

    // --- Game Config ---
    const GRAVITY = 0.45;
    const FLAP_STRENGTH = -7.5;
    const PIPE_WIDTH = 60;
    const PIPE_GAP = 160;
    const PIPE_SPEED = 2.5;
    const PIPE_SPAWN_INTERVAL = 1600; // ms
    const GROUND_HEIGHT = 70;
    const PLAYER_W = 55;  // full body sprite width
    const PLAYER_H = 90;  // full body sprite height

    // --- Game State ---
    let gameState = 'start'; // start | playing | gameover
    let score = 0;
    let bestScore = parseInt(localStorage.getItem('flappyGirlBest')) || 0;
    let player, pipes, clouds, lastPipeSpawn, animFrame;
    let groundOffset = 0;

    // --- Load Avatar (full body cutout) ---
    const avatarImg = new Image();
    avatarImg.src = 'assets/avatar.png';

    // --- Audio Setup ---
    let bgMusic = null;
    let gameOverSound = null;
    let audioDuration = 0;
    let audioReady = false;

    function setupAudio() {
        // Background music (plays from start, stops 3 seconds before end)
        bgMusic = new Audio('assets/reel_audio.m4a');
        bgMusic.volume = 0.5;
        bgMusic.loop = true;

        // Game over sound (last 3 seconds of the reel)
        gameOverSound = new Audio('assets/reel_audio.m4a');
        gameOverSound.volume = 0.7;

        bgMusic.addEventListener('loadedmetadata', () => {
            audioDuration = bgMusic.duration;
            audioReady = true;
            console.log('Audio loaded, duration:', audioDuration);

            // For looping bg music: when it reaches 3 sec before end, restart
            bgMusic.addEventListener('timeupdate', () => {
                if (bgMusic.currentTime >= audioDuration - 3) {
                    bgMusic.currentTime = 0;
                }
            });
        });

        bgMusic.load();
        gameOverSound.load();
    }

    function playBgMusic() {
        if (!audioReady) return;
        try {
            bgMusic.currentTime = 0;
            bgMusic.play().catch(() => { });
        } catch (e) { }
    }

    function stopBgMusic() {
        try {
            bgMusic.pause();
            bgMusic.currentTime = 0;
        } catch (e) { }
    }

    function playGameOverSound() {
        if (!audioReady) return;
        try {
            // Play the last 3 seconds
            gameOverSound.currentTime = Math.max(0, audioDuration - 3);
            gameOverSound.play().catch(() => { });
            // Stop after 3 seconds
            setTimeout(() => {
                try { gameOverSound.pause(); } catch (e) { }
            }, 3200);
        } catch (e) { }
    }

    setupAudio();

    // --- Color Palette ---
    const SKY_TOP = '#4fc3f7';
    const SKY_BOTTOM = '#81d4fa';
    const GROUND_COLOR_1 = '#8BC34A';
    const GROUND_COLOR_2 = '#689F38';
    const PIPE_COLOR = '#4CAF50';
    const PIPE_HIGHLIGHT = '#66BB6A';
    const PIPE_SHADOW = '#388E3C';
    const PIPE_LIP_COLOR = '#43A047';

    // --- Particles ---
    let particles = [];

    class Particle {
        constructor(x, y, color) {
            this.x = x;
            this.y = y;
            this.vx = (Math.random() - 0.5) * 6;
            this.vy = (Math.random() - 0.5) * 6;
            this.life = 1;
            this.decay = 0.02 + Math.random() * 0.03;
            this.size = 3 + Math.random() * 4;
            this.color = color;
        }
        update() {
            this.x += this.vx;
            this.y += this.vy;
            this.vy += 0.1;
            this.life -= this.decay;
        }
        draw() {
            ctx.save();
            ctx.globalAlpha = this.life;
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    // --- Cloud Class ---
    class Cloud {
        constructor(x) {
            this.x = x || W + Math.random() * 200;
            this.y = 30 + Math.random() * 150;
            this.width = 60 + Math.random() * 80;
            this.height = 25 + Math.random() * 20;
            this.speed = 0.3 + Math.random() * 0.4;
            this.opacity = 0.3 + Math.random() * 0.4;
        }
        update() {
            this.x -= this.speed;
            if (this.x + this.width < 0) {
                this.x = W + Math.random() * 100;
                this.y = 30 + Math.random() * 150;
            }
        }
        draw() {
            ctx.save();
            ctx.globalAlpha = this.opacity;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            const cx = this.x + this.width / 2;
            const cy = this.y + this.height / 2;
            ctx.ellipse(cx, cy, this.width / 2, this.height / 2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(cx - this.width * 0.25, cy - this.height * 0.15, this.width * 0.3, this.height * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(cx + this.width * 0.2, cy - this.height * 0.1, this.width * 0.25, this.height * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    // --- Initialize ---
    function init() {
        player = {
            x: 80,
            y: H / 2 - PLAYER_H / 2,
            vy: 0,
            rotation: 0,
            w: PLAYER_W,
            h: PLAYER_H
        };
        pipes = [];
        particles = [];
        score = 0;
        currentScoreEl.textContent = '0';
        lastPipeSpawn = 0;
        groundOffset = 0;

        // Init clouds
        clouds = [];
        for (let i = 0; i < 5; i++) {
            clouds.push(new Cloud(Math.random() * W));
        }
    }

    // --- Drawing Functions ---

    function drawSky() {
        const grad = ctx.createLinearGradient(0, 0, 0, H - GROUND_HEIGHT);
        grad.addColorStop(0, SKY_TOP);
        grad.addColorStop(1, SKY_BOTTOM);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H - GROUND_HEIGHT);
    }

    function drawClouds() {
        clouds.forEach(c => {
            c.update();
            c.draw();
        });
    }

    function drawGround() {
        const groundY = H - GROUND_HEIGHT;

        // Grass layer
        ctx.fillStyle = GROUND_COLOR_1;
        ctx.fillRect(0, groundY, W, GROUND_HEIGHT);

        // Grass stripe pattern (scrolling)
        ctx.fillStyle = GROUND_COLOR_2;
        const stripeW = 40;
        for (let i = -1; i < W / stripeW + 2; i++) {
            const x = (i * stripeW - groundOffset % stripeW);
            ctx.fillRect(x, groundY, stripeW / 2, 8);
        }

        // Dirt
        ctx.fillStyle = '#795548';
        ctx.fillRect(0, groundY + 8, W, GROUND_HEIGHT - 8);

        // Dirt pattern
        ctx.fillStyle = '#6D4C41';
        for (let i = -1; i < W / stripeW + 2; i++) {
            const x = (i * stripeW + stripeW / 2 - groundOffset % stripeW);
            ctx.fillRect(x, groundY + 18, 20, 4);
        }

        // Top edge
        ctx.fillStyle = '#33691E';
        ctx.fillRect(0, groundY, W, 3);
    }

    function drawPipe(pipe) {
        const lipHeight = 26;
        const lipOverhang = 6;
        const groundY = H - GROUND_HEIGHT;

        // --- Top pipe body ---
        ctx.fillStyle = PIPE_COLOR;
        ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topHeight);
        ctx.fillStyle = PIPE_HIGHLIGHT;
        ctx.fillRect(pipe.x + 3, 0, 8, pipe.topHeight);
        ctx.fillStyle = PIPE_SHADOW;
        ctx.fillRect(pipe.x + PIPE_WIDTH - 8, 0, 8, pipe.topHeight);

        // Top pipe lip
        ctx.fillStyle = PIPE_LIP_COLOR;
        ctx.fillRect(pipe.x - lipOverhang, pipe.topHeight - lipHeight, PIPE_WIDTH + lipOverhang * 2, lipHeight);
        ctx.fillStyle = PIPE_HIGHLIGHT;
        ctx.fillRect(pipe.x - lipOverhang + 3, pipe.topHeight - lipHeight, 8, lipHeight);
        ctx.fillStyle = PIPE_SHADOW;
        ctx.fillRect(pipe.x + PIPE_WIDTH + lipOverhang - 8, pipe.topHeight - lipHeight, 8, lipHeight);
        ctx.strokeStyle = '#2E7D32';
        ctx.lineWidth = 2;
        ctx.strokeRect(pipe.x - lipOverhang, pipe.topHeight - lipHeight, PIPE_WIDTH + lipOverhang * 2, lipHeight);

        // --- Bottom pipe ---
        const bottomY = pipe.topHeight + PIPE_GAP;
        const bottomHeight = groundY - bottomY;
        ctx.fillStyle = PIPE_COLOR;
        ctx.fillRect(pipe.x, bottomY, PIPE_WIDTH, bottomHeight);
        ctx.fillStyle = PIPE_HIGHLIGHT;
        ctx.fillRect(pipe.x + 3, bottomY, 8, bottomHeight);
        ctx.fillStyle = PIPE_SHADOW;
        ctx.fillRect(pipe.x + PIPE_WIDTH - 8, bottomY, 8, bottomHeight);

        // Bottom pipe lip
        ctx.fillStyle = PIPE_LIP_COLOR;
        ctx.fillRect(pipe.x - lipOverhang, bottomY, PIPE_WIDTH + lipOverhang * 2, lipHeight);
        ctx.fillStyle = PIPE_HIGHLIGHT;
        ctx.fillRect(pipe.x - lipOverhang + 3, bottomY, 8, lipHeight);
        ctx.fillStyle = PIPE_SHADOW;
        ctx.fillRect(pipe.x + PIPE_WIDTH + lipOverhang - 8, bottomY, 8, lipHeight);
        ctx.strokeStyle = '#2E7D32';
        ctx.lineWidth = 2;
        ctx.strokeRect(pipe.x - lipOverhang, bottomY, PIPE_WIDTH + lipOverhang * 2, lipHeight);
    }

    function drawPlayer() {
        ctx.save();
        const cx = player.x + player.w / 2;
        const cy = player.y + player.h / 2;

        ctx.translate(cx, cy);

        // Tilt based on velocity (subtle for body)
        const targetRot = Math.min(Math.max(player.vy * 3, -20), 45);
        player.rotation += (targetRot - player.rotation) * 0.12;
        ctx.rotate(player.rotation * Math.PI / 180);

        // Draw glow behind character
        const glowGrad = ctx.createRadialGradient(0, 0, player.h * 0.3, 0, 0, player.h * 0.8);
        glowGrad.addColorStop(0, 'rgba(255, 107, 157, 0.25)');
        glowGrad.addColorStop(1, 'rgba(255, 107, 157, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(0, 0, player.h * 0.8, 0, Math.PI * 2);
        ctx.fill();

        // Draw full body sprite
        if (avatarImg.complete && avatarImg.naturalWidth > 0) {
            ctx.drawImage(avatarImg, -player.w / 2, -player.h / 2, player.w, player.h);
        } else {
            // Fallback
            ctx.fillStyle = '#ff6b9d';
            ctx.fillRect(-player.w / 2, -player.h / 2, player.w, player.h);
            ctx.fillStyle = 'white';
            ctx.font = '28px serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🧍‍♀️', 0, 0);
        }

        ctx.restore();
    }

    function drawParticles() {
        for (let i = particles.length - 1; i >= 0; i--) {
            particles[i].update();
            particles[i].draw();
            if (particles[i].life <= 0) {
                particles.splice(i, 1);
            }
        }
    }

    function spawnScoreParticles() {
        const colors = ['#fdcb6e', '#ff6b9d', '#fff', '#ffeaa7'];
        for (let i = 0; i < 12; i++) {
            particles.push(new Particle(
                player.x + player.w / 2,
                player.y + player.h / 2,
                colors[Math.floor(Math.random() * colors.length)]
            ));
        }
    }

    function spawnCrashParticles() {
        const colors = ['#ff6b6b', '#ff6b9d', '#ee5a24', '#fff'];
        for (let i = 0; i < 20; i++) {
            const p = new Particle(
                player.x + player.w / 2,
                player.y + player.h / 2,
                colors[Math.floor(Math.random() * colors.length)]
            );
            p.vx *= 2;
            p.vy *= 2;
            p.size *= 1.5;
            particles.push(p);
        }
    }

    // --- City Silhouette (Background) ---
    let buildings = [];
    function generateBuildings() {
        buildings = [];
        let x = 0;
        while (x < W + 100) {
            const w = 20 + Math.random() * 40;
            const h = 40 + Math.random() * 100;
            buildings.push({ x, w, h });
            x += w + 5 + Math.random() * 15;
        }
    }
    generateBuildings();

    function drawCitySilhouette() {
        const groundY = H - GROUND_HEIGHT;
        ctx.fillStyle = 'rgba(100, 120, 150, 0.15)';
        buildings.forEach(b => {
            ctx.fillRect(b.x, groundY - b.h, b.w, b.h);
            ctx.fillStyle = 'rgba(255, 255, 200, 0.08)';
            for (let wy = groundY - b.h + 8; wy < groundY - 10; wy += 14) {
                for (let wx = b.x + 5; wx < b.x + b.w - 5; wx += 10) {
                    ctx.fillRect(wx, wy, 5, 6);
                }
            }
            ctx.fillStyle = 'rgba(100, 120, 150, 0.15)';
        });
    }

    // --- Collision Detection (rect-rect for body sprite) ---
    function checkCollision() {
        // Use a slightly smaller hitbox for forgiveness
        const margin = 8;
        const px = player.x + margin;
        const py = player.y + margin;
        const pw = player.w - margin * 2;
        const ph = player.h - margin * 2;

        // Ground / ceiling
        if (py + ph >= H - GROUND_HEIGHT || py <= 0) return true;

        // Pipes
        for (const pipe of pipes) {
            const lipOverhang = 6;
            const pipeLeft = pipe.x - lipOverhang;
            const pipeRight = pipe.x + PIPE_WIDTH + lipOverhang;

            // Top pipe
            if (rectOverlap(px, py, pw, ph, pipeLeft, 0, pipeRight - pipeLeft, pipe.topHeight)) return true;

            // Bottom pipe
            const bottomY = pipe.topHeight + PIPE_GAP;
            if (rectOverlap(px, py, pw, ph, pipeLeft, bottomY, pipeRight - pipeLeft, H - GROUND_HEIGHT - bottomY)) return true;
        }
        return false;
    }

    function rectOverlap(x1, y1, w1, h1, x2, y2, w2, h2) {
        return x1 < x2 + w2 && x1 + w1 > x2 && y1 < y2 + h2 && y1 + h1 > y2;
    }

    // --- Game Actions ---
    function flap() {
        player.vy = FLAP_STRENGTH;
        // Trail particles on flap
        for (let i = 0; i < 4; i++) {
            particles.push(new Particle(
                player.x + player.w / 2,
                player.y + player.h,
                'rgba(255, 255, 255, 0.6)'
            ));
        }
    }

    function startGame() {
        init();
        gameState = 'playing';
        startScreen.classList.add('hidden');
        gameoverScreen.classList.add('hidden');
        scoreDisplay.classList.add('visible');
        lastPipeSpawn = performance.now();
        playBgMusic();
        loop();
    }

    function gameOver() {
        gameState = 'gameover';
        spawnCrashParticles();
        scoreDisplay.classList.remove('visible');
        stopBgMusic();
        playGameOverSound();

        if (score > bestScore) {
            bestScore = score;
            localStorage.setItem('flappyGirlBest', bestScore);
        }

        finalScoreEl.textContent = score;
        bestScoreEl.textContent = bestScore;

        // Flash screen
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.fillRect(0, 0, W, H);

        setTimeout(() => {
            gameoverScreen.classList.remove('hidden');
            gameoverScreen.style.animation = 'none';
            void gameoverScreen.offsetHeight;
            gameoverScreen.style.animation = 'fadeIn 0.4s ease';
        }, 300);
    }

    // --- Main Game Loop ---
    function loop(timestamp) {
        if (gameState !== 'playing') return;

        ctx.clearRect(0, 0, W, H);

        // Background
        drawSky();
        drawClouds();
        drawCitySilhouette();

        // Spawn pipes
        if (timestamp - lastPipeSpawn > PIPE_SPAWN_INTERVAL) {
            const minTop = 60;
            const maxTop = H - GROUND_HEIGHT - PIPE_GAP - 60;
            const topHeight = minTop + Math.random() * (maxTop - minTop);
            pipes.push({ x: W, topHeight, scored: false });
            lastPipeSpawn = timestamp;
        }

        // Update & draw pipes
        for (let i = pipes.length - 1; i >= 0; i--) {
            pipes[i].x -= PIPE_SPEED;
            drawPipe(pipes[i]);

            // Score detection
            if (!pipes[i].scored && pipes[i].x + PIPE_WIDTH < player.x) {
                pipes[i].scored = true;
                score++;
                currentScoreEl.textContent = score;
                spawnScoreParticles();
            }

            // Remove offscreen pipes
            if (pipes[i].x + PIPE_WIDTH + 10 < 0) {
                pipes.splice(i, 1);
            }
        }

        // Update ground scroll
        groundOffset += PIPE_SPEED;
        drawGround();

        // Player physics
        player.vy += GRAVITY;
        player.y += player.vy;

        // Draw player
        drawPlayer();

        // Particles
        drawParticles();

        // Collision
        if (checkCollision()) {
            gameOver();
            return;
        }

        animFrame = requestAnimationFrame(loop);
    }

    // --- Event Listeners ---
    function handleInput(e) {
        if (gameState === 'playing') {
            e.preventDefault();
            flap();
        }
    }

    // Keyboard
    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
            if (gameState === 'start') {
                startGame();
            } else if (gameState === 'gameover') {
                startGame();
            } else {
                handleInput(e);
            }
        }
    });

    // Touch / Click on canvas
    canvas.addEventListener('click', (e) => {
        if (gameState === 'playing') {
            handleInput(e);
        }
    });

    canvas.addEventListener('touchstart', (e) => {
        if (gameState === 'playing') {
            handleInput(e);
        }
    }, { passive: false });

    // Buttons
    startBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startGame();
    });

    restartBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startGame();
    });

    // --- Idle animation on start screen ---
    function idleLoop() {
        if (gameState !== 'start') return;
        ctx.clearRect(0, 0, W, H);
        drawSky();
        drawClouds();
        drawCitySilhouette();

        groundOffset += 1;
        drawGround();

        requestAnimationFrame(idleLoop);
    }

    // Start idle animation once avatar is loaded
    avatarImg.onload = () => {
        init();
        idleLoop();
    };

    avatarImg.onerror = () => {
        init();
        idleLoop();
    };

    if (avatarImg.complete) {
        init();
        idleLoop();
    }
})();
