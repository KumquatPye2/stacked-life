"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Simulation, maxNeighbors, defaultRules } = require("../wwwroot/js/engine.js");
const fixtures = require("./fixtures/legacy.json");

function rows(simulation) {
  return simulation.grids.map(grid => Array.from({ length: simulation.size }, (_, y) =>
    Array.from(grid.slice(y * simulation.size, (y + 1) * simulation.size)).join("")));
}

// These expected states were captured from the unmodified original step functions,
// without using the new engine. Each source hash is recorded in the fixture.
for (const fixture of fixtures) {
  test(`Matches original ${fixture.filename}: ${fixture.scenario}`, () => {
    const simulation = new Simulation(fixture);
    fixture.initial.forEach((grid, layer) => grid.forEach((row, y) => {
      [...row].forEach((alive, x) => { if (alive === "1") simulation.setCell(layer, x, y); });
    }));
    fixture.generations.forEach((expected, generation) => {
      simulation.step();
      assert.deepEqual(rows(simulation), expected, `generation ${generation + 1}`);
    });
  });
}

function seededRandom(seed = 17) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Independent, intentionally simple O(layers²) specification for arbitrary stacks.
// Counts each relevant source layer directly rather than using a running sum.
function referenceStep(grids, size, rules, feedback) {
  const result = grids.map(() => new Uint8Array(size * size));
  function ring(layer, x, y) {
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) count += grids[layer][(y + dy) * size + x + dx];
    }
    return count;
  }
  for (let layer = 0; layer < grids.length; layer++) {
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
      const index = y * size + x;
      let count = ring(layer, x, y);
      for (let below = 0; below < layer; below++) count += ring(below, x, y) + grids[below][index];
      if (feedback && layer === 0 && grids.length > 1) {
        count += ring(grids.length - 1, x, y) + grids[grids.length - 1][index];
      }
      const rule = rules[layer];
      result[layer][index] = Number(grids[layer][index]
        ? count >= rule.underpop && count <= rule.overpop : count === rule.rebirth);
    }
  }
  return result;
}

for (const layers of [1, 2, 3, 4, 7, 12, 25]) for (const feedback of [false, true]) {
  test(`Generalizes to ${layers} layers, feedback ${feedback}`, () => {
    const random = seededRandom(183 + layers);
    const rules = Array.from({ length: layers }, (_, layer) => {
      const max = maxNeighbors(layer, layers, feedback);
      const underpop = Math.floor(random() * (max + 1));
      return { underpop, overpop: underpop + Math.floor(random() * (max - underpop + 1)), rebirth: Math.floor(random() * (max + 1)) };
    });
    const simulation = new Simulation({ layers, size: 9, feedback, rules }).seed("random", random);
    let expected = simulation.grids.map(grid => grid.slice());
    for (let i = 0; i < 5; i++) {
      expected = referenceStep(expected, 9, rules, feedback);
      simulation.step();
      assert.deepEqual(simulation.grids, expected);
      assert.deepEqual(simulation.population, expected.map(grid => grid.reduce((sum, value) => sum + value, 0)));
      assert.equal(simulation.generation, i + 1);
    }
  });
}

test("Classic Conway blinker oscillates without within-generation interference", () => {
  const simulation = new Simulation({ layers: 1, size: 9 }).seed("blinker");
  const initial = rows(simulation);
  simulation.step();
  assert.notDeepEqual(rows(simulation), initial);
  assert.equal(simulation.population[0], 3);
  assert.equal(simulation.grids[0][3 * 9 + 4], 1);
  assert.equal(simulation.grids[0][5 * 9 + 4], 1);
  simulation.step();
  assert.deepEqual(rows(simulation), initial);
});

test("Dead border remains dead even when empty cells reproduce with zero neighbors", () => {
  const simulation = new Simulation({ layers: 5, size: 7, rules: Array.from({ length: 5 }, () => ({ underpop: 0, overpop: 0, rebirth: 0 })) });
  simulation.step();
  assert.deepEqual(simulation.population, [25, 25, 25, 25, 25]);
  for (const grid of simulation.grids) for (let i = 0; i < 7; i++) {
    assert.equal(grid[i], 0);
    assert.equal(grid[42 + i], 0);
    assert.equal(grid[i * 7], 0);
    assert.equal(grid[i * 7 + 6], 0);
  }
});

test("Reset restores seed, populations, and generation while reusing buffers", () => {
  const simulation = new Simulation({ layers: 8, size: 11 }).seed();
  const initial = rows(simulation);
  const buffers = new Set([...simulation.grids, ...simulation.next]);
  for (let i = 0; i < 10; i++) simulation.step();
  simulation.seed();
  assert.deepEqual(rows(simulation), initial);
  assert.deepEqual(simulation.population, Array(8).fill(5));
  assert.equal(simulation.generation, 0);
  for (const grid of [...simulation.grids, ...simulation.next]) assert.ok(buffers.has(grid));
});

test("Validates layer counts and rules without replacing valid rules on failure", () => {
  for (const layers of [0, -1, 2.5, NaN, Infinity, "3"]) assert.throws(() => new Simulation({ layers }), RangeError);
  const simulation = new Simulation({ layers: 4 });
  const before = simulation.rules;
  assert.throws(() => simulation.setRules([{ underpop: 0, overpop: 8, rebirth: 3 }]), RangeError);
  const invalid = defaultRules(4);
  invalid[2].rebirth = 27;
  assert.throws(() => simulation.setRules(invalid), /0 to 26/);
  invalid[2].rebirth = 3;
  invalid[0].underpop = 4;
  assert.throws(() => simulation.setRules(invalid), /minimum cannot exceed/);
  assert.equal(simulation.rules, before);
  assert.throws(() => simulation.setCell(0, 0, 0), RangeError);
});

test("One-layer feedback does not count the layer twice", () => {
  const a = new Simulation({ layers: 1, size: 15 }).seed("glider");
  const b = new Simulation({ layers: 1, size: 15, feedback: true }).seed("glider");
  for (let i = 0; i < 30; i++) { a.step(); b.step(); assert.deepEqual(a.grids, b.grids); }
});
