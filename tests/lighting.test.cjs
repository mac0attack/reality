const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cornerAt, edgeReflections } = require('../lighting.js');

test('interaction lighting follows a clockwise corner path across repeated circuits', () => {
  const positions = Array.from({ length: 9 }, (_, step) => cornerAt(step));
  const circuit = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }];
  assert.deepEqual(positions, [...circuit, ...circuit, circuit[0]]);
});

const tile = (left, top, width = 100, height = 100) => ({
  rect: { left, top, right: left + width, bottom: top + height, width, height }
});

test('a long bevel picks up separate portions of staggered silver and gold neighbors', () => {
  const receiver = tile(0, 40, 100, 240);
  const silver = tile(116, 0);
  const gold = tile(132, 124);
  const below = tile(40, 296);
  const entries = [receiver, silver, gold, below];
  assert.deepEqual(edgeReflections(receiver, entries), [
    { side: 'right', neighbor: silver, gap: 16, start: 0, end: 60 },
    { side: 'bottom', neighbor: below, gap: 16, start: 40, end: 100 },
    { side: 'right', neighbor: gold, gap: 32, start: 84, end: 184 }
  ]);
  assert.deepEqual(edgeReflections(silver, [receiver, silver]), [
    { side: 'left', neighbor: receiver, gap: 16, start: 40, end: 100 }
  ]);
  assert.deepEqual(edgeReflections(below, [receiver, below]), [
    { side: 'top', neighbor: receiver, gap: 16, start: 0, end: 60 }
  ]);
});

test('exposed bevels ignore distant tiles, diagonal slivers and overlapping boxes', () => {
  const receiver = tile(0, 0);
  assert.deepEqual(edgeReflections(receiver, [
    receiver, tile(164, 0), tile(116, 98), tile(116, 116), tile(80, 10)
  ]), []);
});
