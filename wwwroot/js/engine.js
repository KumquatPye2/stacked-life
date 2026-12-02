/* Stacked Life: the simulation is independent of the browser and renderer. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StackedLife = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  function positiveInteger(value, name, minimum = 1) {
    if (!Number.isSafeInteger(value) || value < minimum) {
      throw new RangeError(`${name} must be an integer of at least ${minimum}.`);
    }
  }

  // An upper layer inherits all lower-layer rings AND their center cells.
  // Feedback adds the top layer's 3-by-3 neighborhood to the bottom layer.
  function maxNeighbors(layer, layerCount, feedback = false) {
    return layer === 0 && feedback && layerCount > 1 ? 17 : 8 + 9 * layer;
  }

  function defaultRules(layerCount, feedback = false) {
    positiveInteger(layerCount, "Layer count");
    return Array.from({ length: layerCount }, (_, layer) => {
      if (feedback && layerCount > 1) return { underpop: 4, overpop: 4, rebirth: 4 };
      return layer === 0
        ? { underpop: 2, overpop: 3, rebirth: 3 }
        : { underpop: 3, overpop: 4, rebirth: 4 };
    });
  }

  function validateRules(rules, layerCount, feedback) {
    if (!Array.isArray(rules) || rules.length !== layerCount) {
      throw new RangeError("Provide one rule for each layer.");
    }
    return rules.map((rule, layer) => {
      const max = maxNeighbors(layer, layerCount, feedback);
      for (const key of ["underpop", "overpop", "rebirth"]) {
        if (!Number.isInteger(rule[key]) || rule[key] < 0 || rule[key] > max) {
          throw new RangeError(`Layer ${layer + 1}: neighbor counts must be integers from 0 to ${max}.`);
        }
      }
      if (rule.underpop > rule.overpop) {
        throw new RangeError(`Layer ${layer + 1}: survival minimum cannot exceed maximum.`);
      }
      return { underpop: rule.underpop, overpop: rule.overpop, rebirth: rule.rebirth };
    });
  }

  function neighbors(grid, index, size) {
    return grid[index - size - 1] + grid[index - size] + grid[index - size + 1]
      + grid[index - 1] + grid[index + 1]
      + grid[index + size - 1] + grid[index + size] + grid[index + size + 1];
  }

  class Simulation {
    constructor({ size = 100, layers = 3, feedback = false, rules } = {}) {
      positiveInteger(size, "Grid size", 5);
      positiveInteger(layers, "Layer count");
      if (typeof feedback !== "boolean") throw new TypeError("Feedback must be true or false.");
      this.size = size;
      this.layerCount = layers;
      this.feedback = feedback;
      this.rules = validateRules(rules || defaultRules(layers, feedback), layers, feedback);
      this.grids = Array.from({ length: layers }, () => new Uint8Array(size * size));
      this.next = Array.from({ length: layers }, () => new Uint8Array(size * size));
      this.population = Array(layers).fill(0);
      this.generation = 0;
    }

    setRules(rules) {
      this.rules = validateRules(rules, this.layerCount, this.feedback);
    }

    setCell(layer, x, y, alive = true) {
      if (!Number.isInteger(layer) || layer < 0 || layer >= this.layerCount
        || !Number.isInteger(x) || !Number.isInteger(y)
        || x < 1 || y < 1 || x >= this.size - 1 || y >= this.size - 1) {
        throw new RangeError("Cells must be inside a layer's dead outer border.");
      }
      const index = y * this.size + x;
      const value = alive ? 1 : 0;
      this.population[layer] += value - this.grids[layer][index];
      this.grids[layer][index] = value;
    }

    seed(pattern = "pentomino", random = Math.random) {
      const patterns = {
        pentomino: [[0, -1], [0, 0], [0, 1], [-1, 0], [1, -1]],
        glider: [[0, -1], [1, 0], [-1, 1], [0, 1], [1, 1]],
        blinker: [[-1, 0], [0, 0], [1, 0]],
        empty: []
      };
      if (pattern !== "random" && !Object.hasOwn(patterns, pattern)) {
        throw new RangeError("Unknown seed pattern.");
      }
      this.grids.forEach(grid => grid.fill(0));
      this.next.forEach(grid => grid.fill(0));
      this.population.fill(0);
      this.generation = 0;
      const center = Math.floor(this.size / 2);
      for (let layer = 0; layer < this.layerCount; layer++) {
        if (pattern === "random") {
          for (let y = 1; y < this.size - 1; y++) {
            for (let x = 1; x < this.size - 1; x++) {
              if (random() < 0.14) this.setCell(layer, x, y);
            }
          }
        } else {
          for (const [x, y] of patterns[pattern]) this.setCell(layer, center + x, center + y);
        }
      }
      return this;
    }

    step() {
      const { size, layerCount, grids, next, rules } = this;
      next.forEach(grid => grid.fill(0));
      this.population.fill(0);
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const index = y * size + x;
          let inherited = 0;
          for (let layer = 0; layer < layerCount; layer++) {
            const own = neighbors(grids[layer], index, size);
            let count = inherited + own;
            if (layer === 0 && this.feedback && layerCount > 1) {
              count += neighbors(grids[layerCount - 1], index, size) + grids[layerCount - 1][index];
            }
            const rule = rules[layer];
            const alive = grids[layer][index]
              ? count >= rule.underpop && count <= rule.overpop
              : count === rule.rebirth;
            if (alive) {
              next[layer][index] = 1;
              this.population[layer]++;
            }
            // Only old states contribute. Feedback does not propagate a second time.
            inherited += own + grids[layer][index];
          }
        }
      }
      this.grids = next;
      this.next = grids;
      this.generation++;
      return this;
    }
  }

  return { Simulation, defaultRules, maxNeighbors, validateRules };
});
