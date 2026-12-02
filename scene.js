// Живая сцена «Метро»: камера медленно идёт по тоннелю. Тюбинги, рельсы и контактный рельс, кабели на стене,
// мигающие лампы, светофор, капли с потолка, пыль в свете ламп, иногда вдали фонарь путника и дальний грохот.
// Рисуется на <canvas> без картинок. Интерфейс прежний: new WarScene.Scene(canvas), window.WarScenePaused.
window.WarScene = (() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  const mod = (a, n) => ((a % n) + n) % n;

  const FLOOR = 0.55;                          // уровень пола (радиус тоннеля = 1, ось y вниз)
  const CHORD = Math.sqrt(1 - FLOOR * FLOOR);  // полуширина пола у стен
  const A0 = Math.asin(FLOOR);                 // угол, где стена встречает пол
  const Z_NEAR = 0.45, RING = 0.55, N_RINGS = 64, L = RING * N_RINGS; // тоннель повторяется через L
  const SPEED = 0.16;                          // скорость шага камеры
  const LAMP_EVERY = 7;                        // лампа на каждом 7-м тюбинге

  class Scene {
    constructor(canvas, opts = {}) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts;
      this.t = 0;
      this.off = rand(0, L);
      this.lampSeed = Array.from({ length: N_RINGS }, () => ({ p: rand(0, 50), broken: Math.random() < 0.18, dead: Math.random() < 0.08 }));
      this.drops = [];
      this.splashes = [];
      this.dust = Array.from({ length: 90 }, () => ({ x: rand(-.9, .9), y: rand(-.9, .5), z: rand(Z_NEAR + .2, 6), p: rand(0, 6), v: rand(.01, .04) }));
      this.falling = [];
      this.nextDrop = .5; this.nextWalker = rand(6, 14); this.walker = null;
      this.nextRumble = rand(18, 35); this.rumble = 0;
      this.resize = this.resize.bind(this);
      this.loop = this.loop.bind(this);
      new ResizeObserver(this.resize).observe(canvas);
      this.resize();
      this.last = performance.now();
      requestAnimationFrame(this.loop);
    }

    resize() {
      const r = this.c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = Math.max(1, r.width);
      this.h = Math.max(1, r.height);
      this.dpr = dpr;
      this.c.width = Math.round(this.w * dpr);
      this.c.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.F = Math.max(this.w * 0.42, this.h * 0.75);
      this.vx = this.w * 0.5; this.vy = this.h * 0.44;
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!document.hidden && !window.WarScenePaused && this.w > 2) { this.update(dt); this.draw(); }
      requestAnimationFrame(this.loop);
    }

    // точка тоннеля (x, y, z) → экран
    P(x, y, z) { return [this.cx + x * this.F / z, this.cy + y * this.F / z]; }
    depth(zw) { return Z_NEAR + mod(zw - this.off, L); }  // мировая координата → расстояние от камеры
    fog(z) { return Math.exp(-z * 0.16); }                 // 1 рядом, 0 в темноте вдали

    lampLevel(i, t) {
      const s = this.lampSeed[i];
      if (s.dead) return 0;
      if (!s.broken) return 0.92 + 0.08 * Math.sin(t * 7 + s.p);
      const f = Math.sin(t * 13 + s.p) + Math.sin(t * 31 + s.p * 2) + Math.sin(t * 2.3 + s.p);
      return f > 0.9 ? 1 : f > -0.4 ? 0.35 : 0.05; // неисправная лампа «трещит»
    }

    update(dt) {
      this.t += dt;
      this.off += SPEED * dt;
      // капли с потолка
      if ((this.nextDrop -= dt) <= 0) {
        this.nextDrop = rand(.25, .9);
        const x = rand(-.7, .7);
        this.drops.push({ x, y: -Math.sqrt(1 - x * x) + .02, zw: this.off + rand(.5, 3.2), v: 0 });
      }
      for (const d of this.drops) {
        d.v += 2.6 * dt; d.y += d.v * dt;
        if (d.y >= FLOOR) { d.done = true; this.splashes.push({ x: d.x, zw: d.zw, a: 1 }); }
      }
      this.drops = this.drops.filter(d => !d.done && this.depth(d.zw) > Z_NEAR + .05 && this.depth(d.zw) < 8);
      for (const s of this.splashes) s.a -= dt * 2.2;
      this.splashes = this.splashes.filter(s => s.a > 0);
      // пыль в воздухе
      for (const d of this.dust) {
        d.y += d.v * dt * 0.3; d.x += Math.sin(this.t * .4 + d.p) * dt * .01;
        d.z -= SPEED * dt;
        if (d.z < Z_NEAR + .1 || d.y > FLOOR) { d.z = rand(3, 6); d.y = rand(-.9, .4); d.x = rand(-.9, .9); }
      }
      // путник с фонарём вдали: подходит ближе, светит и гаснет
      if (!this.walker && (this.nextWalker -= dt) <= 0) {
        this.walker = { zw: this.off + 26, x: rand(-.25, .25), age: 0, life: rand(9, 13) };
      }
      if (this.walker) {
        const w = this.walker;
        w.age += dt; w.zw -= 0.55 * dt;
        if (w.age > w.life) { this.walker = null; this.nextWalker = rand(14, 28); }
      }
      // дальний грохот: тоннель дрожит, с потолка сыплется крошка
      if ((this.nextRumble -= dt) <= 0) {
        this.nextRumble = rand(22, 45); this.rumble = 1.6;
        for (let k = 0; k < 40; k++) { const x = rand(-.8, .8); this.falling.push({ x, y: -Math.sqrt(1 - x * x), z: rand(.8, 5), v: rand(0, .4) }); }
      }
      this.rumble = Math.max(0, this.rumble - dt);
      for (const f of this.falling) { f.v += 1.8 * dt; f.y += f.v * dt; f.z -= SPEED * dt; }
      this.falling = this.falling.filter(f => f.y < FLOOR && f.z > Z_NEAR + .05);
    }

    draw() {
      const g = this.ctx, W = this.w, H = this.h, t = this.t;
      const shake = this.rumble > 0 ? Math.min(1, this.rumble) * 2.2 : 0;
      this.cx = this.vx + (shake ? rand(-shake, shake) : 0) + Math.sin(t * 0.9) * 1.2;  // лёгкое покачивание шага
      this.cy = this.vy + (shake ? rand(-shake, shake) : 0) + Math.abs(Math.sin(t * 1.8)) * 1.4;
      const F = this.F;

      g.fillStyle = '#050605'; g.fillRect(0, 0, W, H);

      // кольца тюбингов от дальних к ближним
      const rings = [];
      for (let i = 0; i < N_RINGS; i++) rings.push({ i, z: this.depth(i * RING) });
      rings.sort((a, b) => b.z - a.z);
      rings.push({ i: -1, z: 0.12, virtual: true }); // ближний край — за кадром, чтобы стены доходили до краёв

      // лампы: где они и как ярко горят — ими освещены стены и пол
      this.lamps = rings.filter(r => !r.virtual && r.i % LAMP_EVERY === 0).map(r => ({ z: r.z, lv: this.lampLevel(r.i, t) }));
      const light = z => { let L2 = 0; for (const l of this.lamps) { const d = (z - l.z) / 0.8; L2 += l.lv / (1 + d * d); } return Math.min(1.3, L2); };

      // стены: кольцевые полосы
      for (let k = 0; k < rings.length - 1; k++) {
        const far = rings[k], near = rings[k + 1];
        if (near.z > far.z) continue; // шов повтора
        const zm = (far.z + near.z) / 2, f = this.fog(zm), li = light(zm) * f;
        const shade = (far.i % 2 ? 0.9 : 1);
        const r0 = (26 * f + 92 * li) * shade + 4, g0 = (29 * f + 80 * li) * shade + 5, b0 = (26 * f + 58 * li) * shade + 4;
        g.fillStyle = `rgb(${Math.round(r0)},${Math.round(g0)},${Math.round(b0)})`;
        g.beginPath();
        g.arc(this.cx, this.cy, F / near.z, 0, Math.PI * 2);
        g.arc(this.cx, this.cy, F / far.z, 0, Math.PI * 2, true);
        g.fill('evenodd');
      }

      // продольные швы тюбингов
      g.lineWidth = 1;
      for (let s = 0; s < 12; s++) {
        const ang = Math.PI - A0 + s * ((Math.PI + 2 * A0) / 11);
        const x = Math.cos(ang), y = Math.sin(ang);
        const [x1, y1] = this.P(x, y, Z_NEAR), [x2, y2] = this.P(x, y, 9);
        const gr = g.createLinearGradient(x1, y1, x2, y2);
        gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.strokeStyle = gr; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }

      // рёбра колец
      for (const r of rings) {
        if (r.virtual) continue;
        const f = this.fog(r.z), li = light(r.z) * f;
        if (f < 0.02) continue;
        g.strokeStyle = `rgba(${Math.round(60 * f + 120 * li)},${Math.round(62 * f + 105 * li)},${Math.round(55 * f + 80 * li)},${0.55 * f + 0.1})`;
        g.lineWidth = Math.max(0.6, 0.035 * F / r.z);
        g.beginPath(); g.arc(this.cx, this.cy, F / r.z, Math.PI - A0, A0 + Math.PI * 2); g.stroke();
        g.strokeStyle = `rgba(0,0,0,${0.5 * f})`; g.lineWidth = Math.max(0.5, 0.012 * F / r.z);
        g.beginPath(); g.arc(this.cx, this.cy, F / r.z * 0.985, Math.PI - A0, A0 + Math.PI * 2); g.stroke();
      }

      // кабели на правой стене (провисают между кронштейнами)
      const cables = [[0.08, '#141512', 0.022], [0.17, '#191a16', 0.018], [0.25, '#121310', 0.026], [-0.02, '#1c1a14', 0.014]];
      for (const [ang, col, th] of cables) {
        const x = Math.cos(ang) * 0.96, y = Math.sin(ang) * 0.96;
        g.strokeStyle = col;
        for (let k = 0; k < rings.length - 1; k++) {
          const far = rings[k], near = rings[k + 1];
          if (near.z > far.z || far.z > 14) continue;
          const zm = (far.z + near.z) / 2;
          const [ax, ay] = this.P(x, y, far.z), [bx, by] = this.P(x, y, near.z), [mx, my] = this.P(x - .01, y + .05, zm);
          g.lineWidth = Math.max(0.6, th * F / zm);
          g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx, my, bx, by); g.stroke();
        }
      }

      // пол: насыпь, шпалы, рельсы, контактный рельс
      const [fl1x, fl1y] = this.P(-CHORD, FLOOR, Z_NEAR), [fr1x] = this.P(CHORD, FLOOR, Z_NEAR);
      const [fl2x, fl2y] = this.P(-CHORD, FLOOR, 40), [fr2x] = this.P(CHORD, FLOOR, 40);
      const fg = g.createLinearGradient(0, fl1y, 0, fl2y);
      fg.addColorStop(0, '#1d1b17'); fg.addColorStop(0.35, '#100f0c'); fg.addColorStop(1, '#060605');
      g.fillStyle = fg;
      g.beginPath(); g.moveTo(fl1x, fl1y); g.lineTo(fr1x, fl1y); g.lineTo(fr2x, fl2y); g.lineTo(fl2x, fl2y); g.closePath(); g.fill();
      // свет ламп на насыпи
      for (let k = 0; k < rings.length - 1; k++) {
        const far = rings[k], near = rings[k + 1];
        if (near.z > far.z || far.z > 22) continue;
        const zm = (far.z + near.z) / 2, li = light(zm) * this.fog(zm);
        if (li < 0.03) continue;
        const [ax, ay] = this.P(-CHORD, FLOOR, far.z), [bx] = this.P(CHORD, FLOOR, far.z);
        const [cx3, cy3] = this.P(CHORD, FLOOR, near.z), [dx3] = this.P(-CHORD, FLOOR, near.z);
        g.fillStyle = `rgba(120,100,70,${Math.min(0.5, 0.42 * li)})`;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, ay); g.lineTo(cx3, cy3); g.lineTo(dx3, cy3); g.closePath(); g.fill();
      }

      const SLEEPER = 0.42;
      const s0 = Math.floor(this.off / SLEEPER);
      for (let n = 60; n >= 0; n--) {
        const z = Z_NEAR + (s0 + n) * SLEEPER - this.off;
        if (z < Z_NEAR || z > 22) continue;
        const f = this.fog(z) * (0.35 + 0.9 * light(z)), z2 = z + 0.13;
        const [ax, ay] = this.P(-.5, FLOOR, z), [bx] = this.P(.5, FLOOR, z), [cx2, cy2] = this.P(.5, FLOOR, z2), [dx] = this.P(-.5, FLOOR, z2);
        g.fillStyle = `rgb(${Math.round(52 * f + 8)},${Math.round(42 * f + 7)},${Math.round(32 * f + 6)})`;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, ay); g.lineTo(cx2, cy2); g.lineTo(dx, cy2); g.closePath(); g.fill();
      }
      const rail = (x, h, w, col) => {
        const [a1x, a1y] = this.P(x - w, FLOOR - h, Z_NEAR), [b1x] = this.P(x + w, FLOOR - h, Z_NEAR);
        const [a2x, a2y] = this.P(x - w, FLOOR - h, 30), [b2x] = this.P(x + w, FLOOR - h, 30);
        const rg = g.createLinearGradient(0, a1y, 0, a2y);
        rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.beginPath(); g.moveTo(a1x, a1y); g.lineTo(b1x, a1y); g.lineTo(b2x, a2y); g.lineTo(a2x, a2y); g.closePath(); g.fill();
      };
      rail(-.29, .03, .022, 'rgba(120,118,110,.9)');
      rail(.29, .03, .022, 'rgba(120,118,110,.9)');
      rail(-.29, .034, .008, 'rgba(225,215,190,.75)'); // блик на головке рельса
      rail(.29, .034, .008, 'rgba(225,215,190,.75)');
      rail(.66, .09, .03, 'rgba(70,62,40,.9)'); // контактный рельс с кожухом

      // светофор на левой стене: красный, иногда переключается на зелёный
      const sigZ = this.depth(L * 0.37);
      if (sigZ < 24) {
        const [sx, sy] = this.P(-.86, .12, sigZ), f = this.fog(sigZ) * 0.8 + 0.2;
        const green = Math.sin(t * 0.13) > 0.75;
        const col = green ? [90, 255, 120] : [255, 50, 40];
        const on = green || Math.sin(t * 3) > -0.2;
        g.fillStyle = '#0b0b0a'; const bw = Math.max(2, 0.05 * this.F / sigZ);
        g.fillRect(sx - bw, sy - bw * 2.2, bw * 2, bw * 4.4);
        if (on) this.glow(sx, sy - (green ? -bw : bw), Math.max(6, 0.5 * this.F / sigZ), col, 0.55 * f, Math.max(1.2, bw * .55));
      }

      // лампы на стене: свет на стене и на полу
      for (const r of rings) {
        if (r.virtual || r.i % LAMP_EVERY || r.z > 26) continue;
        const lv = this.lampLevel(r.i, t);
        const side = (r.i / LAMP_EVERY) % 2 ? 1 : -1, ang = side > 0 ? -0.62 : Math.PI + 0.62;
        const x = Math.cos(ang) * 0.93, y = Math.sin(ang) * 0.93;
        const [lx, ly] = this.P(x, y, r.z), f = this.fog(r.z);
        const s = this.F / r.z;
        g.fillStyle = '#121210'; g.fillRect(lx - s * .045, ly - s * .02, s * .09, s * .04);
        if (lv < 0.06) continue;
        const [px, py] = this.P(x * 0.55, FLOOR, r.z);
        this.glow(px, py, s * .55, [255, 190, 110], 0.16 * lv * f, 0, 0.35);  // пятно на полу
        this.glow(lx, ly, s * .7, [255, 196, 120], 0.38 * lv * (0.25 + 0.75 * f), Math.max(1, s * .022));
      }

      // путник с фонарём
      if (this.walker) {
        const w = this.walker, z = this.depth(w.zw);
        const k = Math.min(1, w.age / 1.5) * Math.min(1, (w.life - w.age) / 1.5);
        if (z > 1.5 && k > 0) {
          const bob = Math.sin(w.age * 6) * 0.015;
          const [x, y] = this.P(w.x, 0.15 + bob, z), [fx, fy] = this.P(w.x * 0.8, FLOOR, z - 1.2);
          const sweep = Math.sin(w.age * 0.9) * 0.15;
          this.glow(fx + sweep * this.F / z, fy, this.F / z * 1.1, [210, 225, 255], 0.22 * k, 0, 0.4);
          this.glow(x, y, this.F / z * 1.4, [215, 228, 255], 0.5 * k, Math.max(1.2, this.F / z * .03));
          // силуэт
          const s = this.F / z;
          g.fillStyle = `rgba(0,0,0,${0.85 * k})`;
          g.fillRect(x - s * .07, y + s * .02, s * .14, s * .36);
          g.beginPath(); g.arc(x, y - s * .04, s * .06, 0, Math.PI * 2); g.fill();
        }
      }

      // капли и брызги
      g.strokeStyle = 'rgba(170,200,210,.55)'; g.lineWidth = 1;
      for (const d of this.drops) {
        const z = this.depth(d.zw); const [x, y] = this.P(d.x, d.y, z), [, y2] = this.P(d.x, d.y - .04, z);
        g.beginPath(); g.moveTo(x, y2); g.lineTo(x, y); g.stroke();
      }
      for (const s of this.splashes) {
        const z = this.depth(s.zw); const [x, y] = this.P(s.x, FLOOR, z), r = (1 - s.a) * 0.08 * this.F / z;
        g.strokeStyle = `rgba(170,200,210,${0.5 * s.a})`;
        g.beginPath(); g.ellipse(x, y, r + 1, (r + 1) * 0.3, 0, 0, Math.PI * 2); g.stroke();
      }
      // крошка при грохоте
      g.fillStyle = 'rgba(150,140,120,.8)';
      for (const f of this.falling) { const [x, y] = this.P(f.x, f.y, f.z); g.fillRect(x, y, 1.4, 1.4); }
      // пыль, видна у ламп
      for (const d of this.dust) {
        const [x, y] = this.P(d.x, d.y, d.z), a = (0.25 + 0.2 * Math.sin(t * 2 + d.p)) * this.fog(d.z);
        g.fillStyle = `rgba(230,210,170,${a})`; g.fillRect(x, y, 1.3, 1.3);
      }

      // туман у пола, темнота вдали и виньетка
      const mist = g.createLinearGradient(0, this.cy + H * 0.12, 0, H);
      mist.addColorStop(0, 'rgba(60,66,64,0)'); mist.addColorStop(1, `rgba(60,66,64,${0.12 + 0.04 * Math.sin(t * .5)})`);
      g.fillStyle = mist; g.fillRect(0, this.cy, W, H - this.cy);
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.6)');
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      if (this.rumble > 0) { g.fillStyle = `rgba(0,0,0,${0.15 * Math.min(1, this.rumble)})`; g.fillRect(0, 0, W, H); }
    }

    // мягкое свечение (аддитивно) и яркая точка-источник
    glow(x, y, r, [cr, cg, cb], a, core = 0, flat = 1) {
      const g = this.ctx;
      if (a <= 0.003 || r < 1) return;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(x, y); g.scale(1, flat);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`);
      gr.addColorStop(0.35, `rgba(${cr},${cg},${cb},${a * 0.35})`);
      gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
      if (core > 0) {
        g.fillStyle = `rgba(255,245,225,${Math.min(1, a * 2.4)})`;
        g.beginPath(); g.arc(x, y, core, 0, Math.PI * 2); g.fill();
      }
    }
  }

  return { Scene };
})();
