(() => {
  const $ = (id) => document.getElementById(id);
  const HOURS = [ // first minute of each part of the day
    { part: "night", from: 0 },
    { part: "morning", from: 5.5 * 60 },
    { part: "noon", from: 10.5 * 60 },
    { part: "dusk", from: 17 * 60 },
    { part: "night", from: 20.5 * 60 },
  ];
  const SCENES = [
    ["morning-clear", "Morning, clear", "It is gliding in from the right.", 7 * 60],
    ["noon-clear", "Midday, clear", "It is nowhere to be seen.", 12 * 60],
    ["dusk-clear", "Dusk, clear", "It is crossing to the left bank.", 18.5 * 60],
    ["night-clear", "Night, clear", "It is facing you.", 22 * 60],
    ["night-rain", "Night, rain", "It is close, heading left.", 22 * 60],
    ["night-rain-far", "Night, rain, farther out", "It is out past the cypress knees.", 22 * 60],
    ["morning-rain", "Morning, rain", "It has climbed onto the bank.", 7 * 60],
    ["noon-rain", "Midday, rain", "It is still nowhere to be seen.", 12 * 60],
    ["dusk-rain", "Dusk, rain", "It is low in the water on the right.", 18.5 * 60],
  ].map(([id, name, where, time]) => ({ id, name, where, time }));

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const time = $("time"), weather = $("weather"), reset = $("reset");
  let raining = false, far = false, live = true, current = null;

  const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const partAt = (m) => HOURS.filter((h) => m >= h.from).pop().part;
  const clockText = (m) => new Date(2000, 0, 1, 0, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  // One picture per scene, fetched the first time it is needed
  const plates = {};
  function plate(id) {
    if (!plates[id]) {
      const img = new Image();
      img.alt = "";
      img.src = `plates/${id}.webp`;
      plates[id] = img;
      $("plates").append(img);
    }
    return plates[id];
  }
  async function show(id) {
    if (id === current) return;
    current = id;
    const img = plate(id);
    try { await img.decode(); } catch { /* keep the last scene if this one fails */ return; }
    if (id !== current) return;
    // Newest on top, so the lake never fades through an empty page
    $("plates").append(img);
    void img.offsetWidth;
    const old = Object.values(plates).filter((p) => p !== img);
    img.classList.add("on");
    document.body.dataset.scene = id;
    setTimeout(() => { if (id === current) old.forEach((p) => p.classList.remove("on")); }, calm.matches ? 0 : 1700);
  }

  function update(minutes) {
    const part = partAt(minutes);
    if (part !== "night" || !raining) far = false;
    const id = `${part}-${raining ? "rain" : "clear"}${far ? "-far" : ""}`;
    const scene = SCENES.find((s) => s.id === id);
    time.value = minutes;
    time.setAttribute("aria-valuetext", clockText(minutes));
    $("clock").textContent = clockText(minutes);
    const line = scene.where.replace("It", "The alligator");
    if ($("gator").textContent !== line) $("gator").textContent = line;
    weather.setAttribute("aria-pressed", raining);
    reset.hidden = live;
    document.querySelectorAll("#scenes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === id));
    show(id);
    rain(raining);
  }

  SCENES.forEach((s) => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button" data-id="${s.id}" aria-pressed="false"><img src="frames/${s.id}.webp" width="720" height="484" loading="lazy" alt=""><strong>${s.name}</strong><span class="where">${s.where}</span></button>`;
    li.firstChild.addEventListener("click", () => {
      live = false;
      raining = s.id.includes("rain");
      far = s.id.endsWith("far");
      update(s.time);
      scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
    });
    $("scenes").append(li);
  });

  $("hours").addEventListener("submit", (e) => e.preventDefault());
  time.addEventListener("input", () => { live = false; update(+time.value); });
  weather.addEventListener("click", () => { raining = !raining; update(live ? nowMinutes() : +time.value); });
  reset.addEventListener("click", () => { live = true; update(nowMinutes()); time.focus(); });
  setInterval(() => { if (live) update(nowMinutes()); }, 20000);

  // Rain: streaks lean the way they do in the pictures, rings open on the water
  const canvas = $("rain"), ctx = canvas.getContext("2d");
  let drops = [], rings = [], strength = 0, frame = 0, last = 0, onScreen = true, w = 0, h = 0;
  const between = (a, b) => a + Math.random() * (b - a);
  function size() {
    const r = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * r; canvas.height = h * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    drops = Array.from({ length: Math.min(260, Math.round(w * h / 5200)) }, () => {
      const near = Math.random();
      return { x: between(0, w * 1.2), y: between(-h * .2, h), near };
    });
    if (raining) draw(0);
  }
  function draw(dt) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "#e4edf6";
    for (const d of drops) {
      const len = 12 + d.near * 26, speed = 620 + d.near * 620;
      d.y += speed * dt; d.x -= speed * .2 * dt;
      if (d.y > h) { d.y = between(-80, -10); d.x = between(0, w * 1.2); }
      ctx.globalAlpha = strength * (.14 + d.near * .34);
      ctx.lineWidth = .7 + d.near * .8;
      ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - len * .2, d.y + len); ctx.stroke();
    }
    const water = innerHeight * .47;
    if (dt && raining && rings.length < 60) {
      const depth = Math.random();
      rings.push({ x: between(0, w), y: water + 8 + depth * (h - water), size: 5 + depth * 26, age: 0 });
    }
    rings = rings.filter((r) => (r.age += dt * 1.5) < 1);
    ctx.lineWidth = 1;
    for (const r of rings) {
      ctx.globalAlpha = strength * (1 - r.age) * .4;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.size * r.age, r.size * r.age * .24, 0, 0, 7); ctx.stroke();
    }
  }
  function tick(t) {
    const dt = Math.min(.05, (t - last) / 1000 || .016);
    last = t;
    strength = Math.max(0, Math.min(1, strength + (raining ? dt : -dt)));
    draw(dt);
    frame = (raining || strength > 0) && onScreen ? requestAnimationFrame(tick) : 0;
  }
  function rain() {
    if (calm.matches) { strength = raining ? 1 : 0; draw(0); return; }
    if (!frame && onScreen && (raining || strength > 0)) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; rain(); }).observe(canvas);
  addEventListener("resize", size);
  size();

  // The one arrival moment: the lake opens at night, then the light comes up to now
  if (calm.matches) update(nowMinutes());
  else {
    show("night-clear").then(() => setTimeout(() => update(live ? nowMinutes() : +time.value), 900));
    const m = nowMinutes();
    time.value = m;
    $("clock").textContent = clockText(m);
  }
})();
