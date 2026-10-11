import test from 'node:test';
import assert from 'node:assert/strict';
import { HangingRope } from '../src/rope.js';

test('upper rope sags under gravity, lags moving ends, and keeps its segment lengths', () => {
  let start = { x: 0, y: 2.35, z: 0 };
  let end = { x: 0.43, y: 1.49, z: 0 };
  const rope = new HangingRope(start, end);
  for (let frame = 0; frame < 300; frame++) rope.step(1 / 60, start, end);
  assert.ok(rope.points[8].y < (start.y + end.y) / 2 - 0.05);

  for (let frame = 0; frame < 36; frame++) {
    const offset = 0.6 * (frame + 1) / 36;
    start = { x: offset, y: 2.35, z: 0 };
    end = { x: offset + 0.43, y: 1.49, z: 0 };
    rope.step(1 / 60, start, end);
  }
  assert.equal(rope.points[0].x, start.x);
  assert.equal(rope.points.at(-1).x, end.x);
  assert.ok(rope.points[8].x < (start.x + end.x) / 2 - 0.05);
  for (let index = 0; index < rope.points.length - 1; index++) {
    const first = rope.points[index];
    const second = rope.points[index + 1];
    assert.ok(Math.abs(Math.hypot(second.x - first.x, second.y - first.y, second.z - first.z)
      - rope.segmentLength) < 0.01);
  }

  rope.reset({ x: 0, y: 2.35, z: 0 }, { x: 0.43, y: 1.49, z: 0 });
  assert.equal(rope.points[0].x, 0);
  assert.equal(rope.points.at(-1).x, 0.43);
});

test('upper rope stays straight at full extension and slackens when the top is lifted', () => {
  const start = { x: 0, y: 2.35, z: 0 };
  const restEnd = { x: 0.43, y: 1.49, z: 0 };
  const rope = new HangingRope(start, restEnd, Math.hypot(0.43, 0.86));
  for (let frame = 0; frame < 120; frame++) rope.step(1 / 60, start, restEnd);
  assert.ok(Math.abs(rope.points[8].y - (start.y + restEnd.y) / 2) < 1e-6);

  const liftedEnd = { x: 0.43, y: 1.79, z: 0 };
  for (let frame = 0; frame < 120; frame++) rope.step(1 / 60, start, liftedEnd);
  assert.ok(rope.points[8].y < (start.y + liftedEnd.y) / 2 - 0.05);

  rope.step(1 / 60, start, restEnd);
  assert.ok(Math.abs(rope.points[8].y - (start.y + restEnd.y) / 2) < 1e-6);
});

test('slack upper ropes land on the moving wooden top instead of passing through it', () => {
  const start = { x: 0, y: 2.35, z: 0 };
  const end = { x: 0.43, y: 1.523, z: 0 };
  const surface = { x: 0, y: 1.52, z: 0, radius: 0.52 };
  const rope = new HangingRope(start, end, Math.hypot(0.43, 2.35 - end.y), 16, surface);

  const liftedStart = { x: 0.2, y: 2.45, z: 0 };
  const liftedEnd = { x: 0.63, y: 1.923, z: 0 };
  const liftedSurface = { x: 0.2, y: 1.92, z: 0, radius: 0.52 };
  for (let frame = 0; frame < 240; frame++) {
    rope.step(1 / 60, liftedStart, liftedEnd, liftedSurface);
  }
  assert.ok(rope.points.some(point => Math.abs(point.y - liftedSurface.y) < 0.001));
  for (const point of rope.points) {
    if (Math.hypot(point.x - liftedSurface.x, point.z - liftedSurface.z) <= liftedSurface.radius) {
      assert.ok(point.y >= liftedSurface.y - 1e-6);
    }
  }
  assert.equal(rope.points.at(-1).y, liftedEnd.y);
});

