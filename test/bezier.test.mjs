import assert from "node:assert/strict";
import test from "node:test";
import { bezierToAeEase } from "../server/services/bezier.mjs";

test("bezierToAeEase handles linear, F9 easeInOut, expoOut spatial, and non-spatial multi-dim arrays", () => {
  const lin = bezierToAeEase(0, 100, 2, "linear");
  assert.equal(lin.outEase.length, 1);
  assert.equal(lin.outEase[0].influence, 0.1);
  assert.equal(lin.inEase[0].influence, 0.1);
  assert.equal(lin.outEase[0].speed, 0);
  assert.equal(lin.inEase[0].speed, 0);

  const f9 = bezierToAeEase(0, 100, 2, "easeInOut");
  assert.ok(Math.abs(f9.outEase[0].influence - 33) < 0.01);
  assert.ok(Math.abs(f9.inEase[0].influence - 33) < 0.01);
  assert.equal(f9.outEase[0].speed, 0);
  assert.equal(f9.inEase[0].speed, 0);

  const expo = bezierToAeEase([100, 500], [500, 800], 1, "expoOut", true);
  assert.equal(expo.outEase.length, 1);
  assert.ok(Math.abs(expo.outEase[0].influence - 16) < 0.01);
  assert.ok(Math.abs(expo.inEase[0].influence - 70) < 0.01);
  // Distance = 500 over 1s -> avgSpeed = 500; slopeOut = 1 / 0.16 = 6.25 -> speed = 3125
  assert.ok(Math.abs(expo.outEase[0].speed - 3125) < 0.01);
  assert.equal(expo.inEase[0].speed, 0);

  const scale2d = bezierToAeEase([100, 50], [150, 100], 2, [0.2, 0.8, 0.2, 1], false);
  assert.equal(scale2d.outEase.length, 2);
  assert.equal(scale2d.inEase.length, 2);
  assert.ok(Math.abs(scale2d.outEase[0].influence - 20) < 0.01);
  assert.ok(Math.abs(scale2d.inEase[0].influence - 80) < 0.01);
  assert.ok(Math.abs(scale2d.outEase[0].speed - 100) < 0.01); // avg=25, slopeOut=0.8/0.2=4
});
