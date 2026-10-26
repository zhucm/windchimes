import test from 'node:test';
import assert from 'node:assert/strict';
import { WindChimePhysics, CORD_LENGTH, TOP_Y, projectGrab } from '../src/physics.js';

test('pulling a tube upward from front or side raises it without passing above the hanger', () => {
  const anchor = { x: 0, y: 1, z: 0 };
  const resting = projectGrab({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: -1 }, anchor, 1, -1);
  const raised = projectGrab({ x: 0, y: 0.5, z: 10 }, { x: 0, y: 0, z: -1 }, anchor, 1, -1);
  const fullyRaised = projectGrab({ x: 0, y: 1, z: 10 }, { x: 0, y: 0, z: -1 }, anchor, 1, -1);
  const sideRaised = projectGrab({ x: 10, y: 0.5, z: 0 }, { x: -1, y: 0, z: 0 }, anchor, 1, -1);
  assert.ok(Math.hypot(resting.x, resting.z) < 0.001);
  assert.ok(Math.hypot(raised.x, raised.z) > 0.8);
  assert.ok(Math.abs(Math.hypot(fullyRaised.x, fullyRaised.z) - 0.9) < 0.001);
  assert.ok(sideRaised.x > 0.8);
});

test('without wind, every tube hangs below its fixed attachment', () => {
  const physics = new WindChimePhysics();
  let impacts = 0;
  for (let frame = 0; frame < 3600; frame++) {
    impacts += physics.step(1 / 60, 0, frame / 60).length;
  }
  assert.equal(impacts, 0);
  for (const chime of physics.chimes) {
    assert.equal(chime.x, 0);
    assert.equal(chime.z, 0);
    assert.ok(chime.anchor.y - CORD_LENGTH < TOP_Y);
  }
});

test('wind gently sways the wooden top and it settles after the wind stops', () => {
  const physics = new WindChimePhysics();
  let maximum = 0;
  let minimumX = Infinity;
  let maximumX = -Infinity;
  for (let frame = 0; frame < 1800; frame++) {
    physics.step(1 / 60, 0.82, frame / 60);
    maximum = Math.max(maximum, Math.hypot(physics.support.x, physics.support.z));
    minimumX = Math.min(minimumX, physics.support.x);
    maximumX = Math.max(maximumX, physics.support.x);
  }
  assert.ok(maximum > 0.02 && maximum < 0.06);
  assert.ok(minimumX < -0.01 && maximumX > 0.01);
  for (let frame = 1800; frame < 3000; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.ok(Math.hypot(physics.support.x, physics.support.z) < 0.001);
});

test('five minutes of strong wind causes collisions without flipped or escaped tubes', () => {
  const physics = new WindChimePhysics();
  let impacts = 0;
  for (let frame = 0; frame < 18000; frame++) {
    impacts += physics.step(1 / 60, 1, frame / 60).length;
    for (const chime of physics.chimes) {
      const tilt = Math.hypot(chime.x, chime.z);
      const tubeTop = chime.anchor.y - CORD_LENGTH * Math.sqrt(1 - tilt * tilt);
      assert.ok(Number.isFinite(tilt));
      assert.ok(tilt <= 0.900001);
      assert.ok(tubeTop < TOP_Y - 0.05);
    }
  }
  assert.ok(impacts > 0);
});

test('the default breeze produces audible collision events', () => {
  const physics = new WindChimePhysics();
  let audible = 0;
  for (let frame = 0; frame < 1200; frame++) {
    audible += physics.step(1 / 60, 0.42, frame / 60)
      .filter(impact => impact.intensity >= 0.1).length;
  }
  assert.ok(audible > 0);
});

test('a lifted tube stays in hand, then falls and hits another tube after release', () => {
  const physics = new WindChimePhysics();
  physics.beginDrag(3);
  physics.dragTo(0, 0.86);
  for (let frame = 0; frame < 90; frame++) physics.step(1 / 60, 0, frame / 60);
  const lifted = physics.chimes[3];
  assert.ok(Math.hypot(lifted.x, lifted.z) > 0.8);
  assert.ok(lifted.anchor.y - CORD_LENGTH * Math.sqrt(1 - lifted.x ** 2 - lifted.z ** 2) > 1);

  physics.endDrag();
  let impacts = 0;
  for (let frame = 90; frame < 1890; frame++) {
    impacts += physics.step(1 / 60, 0, frame / 60).length;
  }
  assert.ok(impacts > 0);
  assert.ok(Math.hypot(lifted.x, lifted.z) < 0.01);
});

test('dragging and releasing the wooden top excites the tubes and causes collisions', () => {
  const physics = new WindChimePhysics();
  physics.beginSupportDrag();
  let impacts = 0;
  for (let frame = 0; frame < 36; frame++) {
    physics.dragSupportTo(0.6 * (frame + 1) / 36, 0);
    impacts += physics.step(1 / 60, 0, frame / 60).length;
  }
  assert.ok(physics.support.x > 0.45 && physics.support.x < 0.6);
  assert.ok(physics.support.y > 0);
  const first = physics.chimes[0];
  const tubeCenterX = first.anchor.x + first.x * (CORD_LENGTH + first.length / 2);
  assert.ok(tubeCenterX - first.restAnchor.x < physics.support.x * 0.8);
  physics.endSupportDrag();
  for (let frame = 36; frame < 636; frame++) {
    impacts += physics.step(1 / 60, 0, frame / 60).length;
  }
  assert.ok(impacts > 0);
  assert.ok(Math.abs(physics.support.x) < 0.001);
});

test('the wooden top lifts, stops at full rope extension below, and falls after release', () => {
  const physics = new WindChimePhysics();
  physics.beginSupportDrag();
  physics.dragSupportTo(0, 0, -1);
  for (let frame = 0; frame < 60; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.equal(physics.support.lift, 0);
  assert.equal(physics.support.y, 0);

  physics.dragSupportTo(0.2, 0, 0.3);
  for (let frame = 60; frame < 120; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.ok(physics.support.lift > 0.29);
  assert.ok(physics.support.y > physics.support.lift);
  physics.dragSupportTo(0.2, 0, 1);
  for (let frame = 120; frame < 180; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.ok(physics.support.lift <= 0.48);

  physics.endSupportDrag();
  for (let frame = 180; frame < 480; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.equal(physics.support.lift, 0);
  assert.ok(Math.abs(physics.support.x) < 0.01);
});

test('a high release rebounds, swings sideways, and makes the tubes collide', () => {
  const physics = new WindChimePhysics();
  physics.beginSupportDrag();
  physics.dragSupportTo(0, 0, 0.45);
  for (let frame = 0; frame < 90; frame++) physics.step(1 / 60, 0, frame / 60);
  physics.endSupportDrag();

  let rebounds = 0;
  let wasRising = false;
  let maximumSwing = 0;
  let collisions = 0;
  let maximumVelocityChange = 0;
  let previousVelocity = physics.support.vy;
  for (let frame = 90; frame < 690; frame++) {
    collisions += physics.step(1 / 60, 0, frame / 60).length;
    maximumVelocityChange = Math.max(maximumVelocityChange, Math.abs(physics.support.vy - previousVelocity));
    previousVelocity = physics.support.vy;
    const rising = physics.support.vy > 0.05;
    if (rising && !wasRising) rebounds++;
    wasRising = rising;
    maximumSwing = Math.max(maximumSwing, Math.hypot(physics.support.x, physics.support.z));
  }
  assert.ok(rebounds >= 2);
  assert.ok(rebounds < 8);
  assert.ok(maximumVelocityChange < 1.6);
  assert.ok(maximumSwing > 0.02);
  assert.ok(collisions > 0);
  assert.equal(physics.support.lift, 0);
});

test('wind slowly turns the chime both ways and the twist settles after wind stops', () => {
  const physics = new WindChimePhysics();
  let minimum = 0;
  let maximum = 0;
  let maximumSpeed = 0;
  for (let frame = 0; frame < 7200; frame++) {
    physics.step(1 / 60, 0.42, frame / 60);
    minimum = Math.min(minimum, physics.support.yaw);
    maximum = Math.max(maximum, physics.support.yaw);
    maximumSpeed = Math.max(maximumSpeed, Math.abs(physics.support.yawVelocity));
  }
  assert.ok(minimum < -0.1 && maximum > 0.1);
  assert.ok(maximumSpeed < 0.1);
  for (let frame = 7200; frame < 9000; frame++) physics.step(1 / 60, 0, frame / 60);
  assert.ok(Math.abs(physics.support.yaw) < 0.01);
});

test('reset returns moving and dragged tubes to their resting positions', () => {
  const physics = new WindChimePhysics();
  for (let frame = 0; frame < 180; frame++) physics.step(1 / 60, 1, frame / 60);
  physics.beginSupportDrag();
  physics.dragSupportTo(0.5, 0);
  for (let frame = 0; frame < 20; frame++) physics.step(1 / 60, 1, 3 + frame / 60);
  physics.beginDrag(2);
  physics.dragTo(0.8, 0);
  physics.step(1 / 60, 1, 3);
  physics.reset();
  assert.equal(physics.dragTarget, null);
  assert.equal(physics.support.x, 0);
  assert.equal(physics.support.vx, 0);
  assert.equal(physics.support.yaw, 0);
  assert.equal(physics.support.yawVelocity, 0);
  assert.equal(physics.support.dragged, false);
  for (const chime of physics.chimes) {
    assert.equal(chime.x, 0);
    assert.equal(chime.z, 0);
    assert.equal(chime.vx, 0);
    assert.equal(chime.vz, 0);
    assert.equal(chime.dragged, false);
    assert.deepEqual(chime.anchor, chime.restAnchor);
  }
  assert.deepEqual(physics.step(1 / 60, 0, 0), []);
});

test('the tubes settle after the wind stops', () => {
  const physics = new WindChimePhysics();
  for (let frame = 0; frame < 900; frame++) physics.step(1 / 60, 1, frame / 60);
  for (let frame = 900; frame < 2700; frame++) physics.step(1 / 60, 0, frame / 60);
  for (const chime of physics.chimes) {
    assert.ok(Math.hypot(chime.x, chime.z) < 0.01);
    assert.ok(Math.hypot(chime.vx, chime.vz) < 0.01);
  }
});
