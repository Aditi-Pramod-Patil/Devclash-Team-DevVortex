// compareAnimations.js

document.addEventListener('DOMContentLoaded', () => {
    const canvasA = document.getElementById('canvas-repo-a');
    const canvasB = document.getElementById('canvas-repo-b');
    
    if (!canvasA || !canvasB) return;

    const ctxA = canvasA.getContext('2d');
    const ctxB = canvasB.getContext('2d');

    // Make canvas resize to match container
    function resizeCanvas(canvas, ctx) {
        const rect = canvas.parentElement.getBoundingClientRect();
        canvas.width = rect.width * window.devicePixelRatio;
        canvas.height = rect.height * window.devicePixelRatio;
        ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
        return rect;
    }

    let rectA, rectB;
    function handleResize() {
        if(canvasA.offsetParent !== null) {
            rectA = resizeCanvas(canvasA, ctxA);
            rectB = resizeCanvas(canvasB, ctxB);
            initParticles();
        }
    }
    
    // We only need to resize/animate when the view is active, but for simplicity we'll just run it.
    window.addEventListener('resize', handleResize);

    // --- REPO A: LOW FRICTION (Clean Node Web) ---
    const particles = [];
    const numParticles = 30;
    
    function initParticles() {
        particles.length = 0;
        if(!rectA) return;
        for (let i = 0; i < numParticles; i++) {
            particles.push({
                x: Math.random() * rectA.width,
                y: Math.random() * rectA.height,
                vx: (Math.random() - 0.5) * 0.5,
                vy: (Math.random() - 0.5) * 0.5,
                radius: Math.random() * 3 + 2
            });
        }
    }

    function drawRepoA() {
        if(!rectA) return;
        ctxA.clearRect(0, 0, canvasA.width, canvasA.height);
        
        ctxA.fillStyle = 'rgba(0, 212, 255, 0.8)';
        ctxA.strokeStyle = 'rgba(0, 212, 255, 0.15)';
        ctxA.lineWidth = 1;

        // Move and draw particles
        for (let i = 0; i < particles.length; i++) {
            let p = particles[i];
            p.x += p.vx;
            p.y += p.vy;
            
            // Bounce
            if (p.x < 0 || p.x > rectA.width) p.vx *= -1;
            if (p.y < 0 || p.y > rectA.height) p.vy *= -1;

            // Draw Node
            ctxA.beginPath();
            ctxA.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctxA.fill();
            
            // Draw Connections
            for (let j = i + 1; j < particles.length; j++) {
                let p2 = particles[j];
                let dist = Math.hypot(p.x - p2.x, p.y - p2.y);
                if (dist < 120) {
                    ctxA.globalAlpha = 1 - (dist / 120);
                    ctxA.beginPath();
                    ctxA.moveTo(p.x, p.y);
                    ctxA.lineTo(p2.x, p2.y);
                    ctxA.stroke();
                }
            }
            ctxA.globalAlpha = 1; // reset
        }
    }

    // --- REPO B: HIGH ENTROPY (Spaghetti Code) ---
    let timeB = 0;
    const lines = [];
    for(let i=0; i<40; i++) {
        lines.push({
            yOffset: Math.random() * 400 - 200,
            amplitude: Math.random() * 100 + 50,
            speed: Math.random() * 0.02 + 0.01,
            phase: Math.random() * Math.PI * 2,
            thickness: Math.random() * 2 + 1,
            colorBase: Math.random() > 0.5 ? '124, 58, 237' : '255, 51, 102' // Purple or Pink
        });
    }

    function drawRepoB() {
        if(!rectB) return;
        ctxB.clearRect(0, 0, canvasB.width, canvasB.height);
        
        ctxB.lineJoin = 'round';
        
        timeB += 1;
        
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i];
            ctxB.beginPath();
            
            ctxB.strokeStyle = `rgba(${line.colorBase}, 0.2)`;
            ctxB.lineWidth = line.thickness;
            
            // Draw a wavy bezier curve across the screen
            let startY = rectB.height / 2 + line.yOffset + Math.sin(timeB * line.speed + line.phase) * line.amplitude;
            let endY = rectB.height / 2 - line.yOffset + Math.cos(timeB * line.speed * 0.8 + line.phase) * line.amplitude;
            let cp1Y = startY + Math.sin(timeB * 0.05) * 200;
            let cp2Y = endY - Math.cos(timeB * 0.05) * 200;
            
            ctxB.moveTo(-50, startY);
            ctxB.bezierCurveTo(rectB.width * 0.33, cp1Y, rectB.width * 0.66, cp2Y, rectB.width + 50, endY);
            
            ctxB.stroke();
        }
    }


    // --- ANIMATION LOOP ---
    function animate() {
        // Only draw if the compare view is actually visible to save CPU
        const compareView = document.getElementById('view-compare');
        if (compareView && !compareView.classList.contains('hidden')) {
            if(!rectA) handleResize(); // initialize if first time opening
            drawRepoA();
            drawRepoB();
        }
        requestAnimationFrame(animate);
    }
    
    // Start loop
    animate();
    
    // Listen for nav clicks to trigger resize correctly when un-hidden
    document.getElementById('nav-compare').addEventListener('click', () => {
        setTimeout(handleResize, 50); // delay to let display:block compute layout
    });
    document.getElementById('btn-compare-hero').addEventListener('click', () => {
        setTimeout(handleResize, 50);
    });
});
