const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cornerAt, adjacentTiles } = require('../lighting.js');

test('corner lighting follows a precise clockwise path without reversing its rotation', () => {
  const positions = Array.from({ length: 9 }, (_, step) => cornerAt(step));
  assert.deepEqual(positions.slice(0, 5), [
    { x: 10, y: 10, angle: 135 },
    { x: 90, y: 10, angle: 225 },
    { x: 90, y: 90, angle: 315 },
    { x: 10, y: 90, angle: 405 },
    { x: 10, y: 10, angle: 495 }
  ]);
  for (let index = 1; index < positions.length; index++) {
    assert.equal(positions[index].angle - positions[index - 1].angle, 90);
    assert.equal(Number(positions[index].x !== positions[index - 1].x) +
      Number(positions[index].y !== positions[index - 1].y), 1);
  }
});

test('bevel reflections use adjacent tiles on each side, never a distant tile or a wrapped row', () => {
  const tile = (id, left, top) => ({ id, rect: {
    left, top, right: left + 100, bottom: top + 100, width: 100, height: 100
  } });
  const gold = tile('gold', 0, 0);
  const silver = tile('silver', 116, 0);
  const below = tile('below', 0, 116);
  const wrapped = tile('wrapped', 116, 232);
  const neighbors = adjacentTiles([gold, silver, below, wrapped]);
  assert.equal(neighbors.get(gold).right, silver);
  assert.equal(neighbors.get(gold).bottom, below);
  assert.equal(neighbors.get(gold).left, null);
  assert.equal(neighbors.get(gold).top, null);
  assert.equal(neighbors.get(silver).left, gold);
  assert.equal(neighbors.get(silver).right, null);
  assert.equal(neighbors.get(silver).bottom, null);
  assert.equal(adjacentTiles([gold]).get(gold).right, null);
});
