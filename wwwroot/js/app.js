/* global StackedLife, THREE */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { Simulation, maxNeighbors } = StackedLife;
  const colors = ["#8bdfb4", "#f08a7e", "#82aef5"];
  const layerColor = layer => colors[layer] || `hsl(${(layer * 137.508 + 150) % 360}, 65%, 70%)`;
  let simulation;
  let visible = [];
  let flatCards = [];
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastStep = performance.now();
  let lastFrame = lastStep;
  let dirty = true;
  let cameraDirty = true;
  let flat = false;
  let renderer, scene, camera, geometry, floor;
  let meshes = [];
  let angle = 0.75, elevation = 0.7, distance = 28;
  let dragging = null;
  const canvas = $("canvas");

  function announce(text, error = false) {
    $("message").textContent = text;
    $("message").classList.toggle("error", error);
  }

  function updatePause() {
    $("pause").textContent = paused ? "Run" : "Pause";
    $("state-label").textContent = paused ? "Paused" : "Running";
    lastStep = performance.now();
  }

  function resetCamera() {
    angle = 0.75;
    elevation = 0.7;
    distance = Math.max($("seed").value === "random" ? simulation.size * 1.5 : 28, simulation.layerCount * 3.5);
    cameraDirty = true;
  }

  function initRenderer() {
    try {
      if (!window.THREE) throw new Error("3D library unavailable");
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setClearColor(0x0d1519);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
      scene.add(new THREE.AmbientLight(0xffffff, 0.65));
      const light = new THREE.DirectionalLight(0xffffff, 0.8);
      light.position.set(20, 40, 30);
      scene.add(light);
      geometry = new THREE.BoxBufferGeometry(0.84, 0.65, 0.84);
      canvas.addEventListener("webglcontextlost", event => {
        event.preventDefault();
        useFallback("The 3D context was lost. You can continue in Layer view.");
      });
    } catch (error) {
      renderer = null;
      useFallback("3D is unavailable in this browser. Layer view runs the same simulation.");
    }
  }

  function useFallback(message) {
    $("view-3d").disabled = true;
    selectView(true);
    announce(message);
  }

  function rebuildMeshes() {
    if (!renderer || $("view-3d").disabled) return;
    for (const mesh of meshes) {
      scene.remove(mesh);
      mesh.material.dispose();
      // r118 owns an instance buffer for every InstancedMesh.
      mesh.dispatchEvent({ type: "dispose" });
    }
    meshes = [];
    if (floor) {
      scene.remove(floor);
      floor.geometry.dispose();
      floor.material.dispose();
    }
    floor = new THREE.GridHelper(simulation.size, simulation.size, 0x3d5758, 0x233438);
    floor.position.y = -0.65;
    scene.add(floor);
    for (let layer = 0; layer < simulation.layerCount; layer++) {
      const material = new THREE.MeshLambertMaterial({ color: layerColor(layer) });
      const mesh = new THREE.InstancedMesh(geometry, material, simulation.size * simulation.size);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      meshes.push(mesh);
      scene.add(mesh);
    }
  }

  function buildRules() {
    $("rules").replaceChildren();
    $("flat-view").replaceChildren();
    flatCards = [];
    simulation.rules.forEach((rule, layer) => {
      const fieldset = document.createElement("fieldset");
      fieldset.className = "rule";
      fieldset.style.setProperty("--layer-color", layerColor(layer));
      const legend = document.createElement("legend");
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      legend.append(swatch, `Layer ${layer + 1}${layer === 0 ? " · bottom" : layer === simulation.layerCount - 1 ? " · top" : ""}`);
      fieldset.append(legend);
      const description = document.createElement("p");
      description.className = "rule-description";
      description.textContent = `Neighbor count: 0–${maxNeighbors(layer, simulation.layerCount, simulation.feedback)}`;
      fieldset.append(description);
      const row = document.createElement("div");
      row.className = "rule-grid";
      for (const [key, text] of [["underpop", "Survive ≥"], ["overpop", "Survive ≤"], ["rebirth", "Born at"]]) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.id = `layer-${layer}-${key}`;
        input.type = "number";
        input.min = "0";
        input.max = String(maxNeighbors(layer, simulation.layerCount, simulation.feedback));
        input.step = "1";
        input.required = true;
        input.value = rule[key];
        input.setAttribute("aria-label", `Layer ${layer + 1}: ${text}`);
        label.append(text, input);
        row.append(label);
      }
      fieldset.append(row);
      const showLabel = document.createElement("label");
      showLabel.className = "check";
      const show = document.createElement("input");
      show.type = "checkbox";
      show.checked = true;
      show.setAttribute("aria-label", `Show layer ${layer + 1}`);
      const population = document.createElement("span");
      population.id = `count-${layer}`;
      showLabel.append(show, "Show layer · ", population);
      show.addEventListener("change", () => { visible[layer] = show.checked; dirty = true; });
      fieldset.append(showLabel);
      $("rules").append(fieldset);

      const card = document.createElement("section");
      card.className = "flat-card";
      card.style.setProperty("--layer-color", layerColor(layer));
      const heading = document.createElement("h3");
      const name = document.createElement("span");
      const cardSwatch = document.createElement("span");
      cardSwatch.className = "swatch";
      name.append(cardSwatch, `Layer ${layer + 1}`);
      const count = document.createElement("span");
      heading.append(name, count);
      const board = document.createElement("canvas");
      board.width = board.height = simulation.size * 3;
      board.setAttribute("role", "img");
      board.setAttribute("aria-label", `Live cells in layer ${layer + 1}`);
      card.append(heading, board);
      $("flat-view").append(card);
      flatCards.push({ card, count, board, context: board.getContext("2d") });
    });
  }

  function buildStack(options) {
    try {
      // Validate and allocate before replacing the current experiment.
      const next = new Simulation(options).seed($("seed").value);
      simulation = next;
      visible = Array(simulation.layerCount).fill(true);
      buildRules();
      rebuildMeshes();
      resetCamera();
      dirty = true;
      lastStep = performance.now();
      $("layer-total").textContent = `${simulation.layerCount} ${simulation.layerCount === 1 ? "layer" : "layers"}`;
      $("topology").textContent = `${simulation.layerCount} ${simulation.layerCount === 1 ? "layer" : "layers"} · ${simulation.feedback && simulation.layerCount > 1 ? "feedback" : "forward"}`;
      announce(`Built ${simulation.layerCount} ${simulation.layerCount === 1 ? "layer" : "layers"}.`);
      updateStats();
    } catch (error) {
      paused = true;
      updatePause();
      announce(error instanceof RangeError ? error.message : "This stack could not be built. Try fewer layers or a smaller grid.", true);
    }
  }

  function reseed() {
    simulation.seed($("seed").value);
    lastStep = performance.now();
    dirty = true;
    updateStats();
    announce("Restarted with the selected seed and current rules.");
  }

  function updateStats() {
    $("generation").textContent = simulation.generation.toLocaleString();
    const total = simulation.population.reduce((sum, n) => sum + n, 0);
    $("population").textContent = total.toLocaleString();
    $("empty-message").hidden = total > 0;
    simulation.population.forEach((count, layer) => {
      $(`count-${layer}`).textContent = `${count.toLocaleString()} alive`;
      flatCards[layer].count.textContent = `${count.toLocaleString()} alive`;
    });
  }

  function selectView(value) {
    flat = value;
    $("viewport").hidden = flat;
    $("flat-view").hidden = !flat;
    $("view-3d").classList.toggle("selected", !flat);
    $("view-2d").classList.toggle("selected", flat);
    $("view-3d").setAttribute("aria-pressed", String(!flat));
    $("view-2d").setAttribute("aria-pressed", String(flat));
    $("home-view").disabled = flat;
    $("rotate").disabled = flat;
    $("view-help").textContent = flat ? "Each grid shows one layer from above" : "Drag to orbit · Scroll to zoom";
    dirty = cameraDirty = true;
  }

  function drawCells() {
    const size = simulation.size;
    simulation.grids.forEach((grid, layer) => {
      if (flat) {
        const { card, context, board } = flatCards[layer];
        card.hidden = !visible[layer];
        if (!visible[layer] || !context) return;
        context.fillStyle = "#0d1519";
        context.fillRect(0, 0, board.width, board.height);
        context.fillStyle = layerColor(layer);
        for (let index = 0; index < grid.length; index++) {
          if (grid[index]) context.fillRect((index % size) * 3, Math.floor(index / size) * 3, 3, 3);
        }
      } else if (meshes[layer]) {
        const mesh = meshes[layer];
        mesh.visible = visible[layer];
        if (!visible[layer]) return;
        const matrix = new THREE.Matrix4();
        let count = 0;
        for (let index = 0; index < grid.length; index++) {
          if (!grid[index]) continue;
          matrix.makeTranslation((index % size) - size / 2 + 0.5, layer * 2, Math.floor(index / size) - size / 2 + 0.5);
          mesh.setMatrixAt(count++, matrix);
        }
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }

  function render3d() {
    if (!renderer || flat || $("view-3d").disabled) return;
    const width = $("viewport").clientWidth, height = $("viewport").clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.far = Math.max(10000, distance * 4);
    camera.updateProjectionMatrix();
    const targetY = simulation.layerCount - 1;
    camera.position.set(Math.cos(angle) * Math.cos(elevation) * distance,
      targetY + Math.sin(elevation) * distance, Math.sin(angle) * Math.cos(elevation) * distance);
    camera.lookAt(0, targetY, 0);
    renderer.render(scene, camera);
  }

  $("preset").addEventListener("change", () => {
    const choice = $("preset").value;
    $("layers").value = choice === "conway" ? 1 : choice === "two" ? 2 : 3;
    $("feedback").checked = choice === "feedback";
    buildStack({ layers: Number($("layers").value), size: Number($("size").value), feedback: $("feedback").checked });
  });
  $("stack-form").addEventListener("submit", event => {
    event.preventDefault();
    const layers = Number($("layers").value);
    if (!Number.isSafeInteger(layers) || layers < 1) { announce("Layer count must be a positive whole number.", true); return; }
    buildStack({ layers, size: Number($("size").value), feedback: $("feedback").checked });
    $("preset").value = "custom";
  });
  $("rules-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      const rules = simulation.rules.map((_, layer) => Object.fromEntries(
        ["underpop", "overpop", "rebirth"].map(key => [key, Number($(`layer-${layer}-${key}`).value)])
      ));
      simulation.setRules(rules);
      reseed();
      $("preset").value = "custom";
      announce("Rules applied. Restarted the experiment.");
    } catch (error) { announce(error.message, true); }
  });
  $("seed").addEventListener("change", () => { reseed(); resetCamera(); });
  $("pause").addEventListener("click", () => { paused = !paused; updatePause(); });
  $("step").addEventListener("click", () => {
    paused = true;
    updatePause();
    simulation.step();
    dirty = true;
    updateStats();
  });
  $("reset").addEventListener("click", reseed);
  $("speed").addEventListener("input", () => {
    const speed = Number($("speed").value);
    $("speed-value").textContent = `${speed} ${speed === 1 ? "generation" : "generations"} / sec`;
    lastStep = performance.now();
  });
  $("view-3d").addEventListener("click", () => selectView(false));
  $("view-2d").addEventListener("click", () => selectView(true));
  $("home-view").addEventListener("click", resetCamera);
  canvas.addEventListener("pointerdown", event => {
    dragging = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!dragging) return;
    angle -= (event.clientX - dragging.x) * 0.008;
    elevation = Math.max(0.08, Math.min(1.5, elevation + (event.clientY - dragging.y) * 0.006));
    dragging = { x: event.clientX, y: event.clientY };
    cameraDirty = true;
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(event, () => { dragging = null; });
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    distance = Math.max(6, Math.min(Math.max(500, simulation.layerCount * 6), distance * Math.exp(event.deltaY * 0.001)));
    cameraDirty = true;
  }, { passive: false });
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat
      || event.target.closest("input, select, textarea, button, a, [contenteditable]")) return;
    const target = event.code === "Space" ? "pause" : event.code === "KeyN" ? "step" : event.code === "KeyR" ? "reset" : null;
    if (target) { event.preventDefault(); $(target).click(); }
  });
  document.addEventListener("visibilitychange", () => { lastStep = performance.now(); lastFrame = lastStep; });
  new ResizeObserver(() => { cameraDirty = true; }).observe($("viewport"));

  buildStack({ layers: 3 });
  initRenderer();
  rebuildMeshes();
  updatePause();
  function frame(now) {
    const elapsed = Math.min(now - lastFrame, 100);
    lastFrame = now;
    if (!document.hidden) {
      if (!paused && now - lastStep >= 1000 / Number($("speed").value)) {
        simulation.step();
        lastStep = now;
        dirty = true;
        updateStats();
      }
      if (!flat && $("rotate").checked && !dragging) { angle += elapsed * 0.00012; cameraDirty = true; }
      if (dirty) drawCells();
      if (dirty || cameraDirty) render3d();
      dirty = cameraDirty = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
