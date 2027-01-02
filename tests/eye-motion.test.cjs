const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-typescript.cjs");
const { createEyeMotion } = require("../src/lib/characters/eyes.ts");

test("drawn eyes glance both ways, retaining blinks and spiral motion", () => {
  for (const style of ["Basic","Dots","Weird","Wavy","Triangle","Button","Cyclops","Burglar Eyes",
    "Googly","Gross","Hot Glow","Shell Shocked","Multiple","Spiral"]) {
    const motion = createEyeMotion(style);
    const {eyeGlance,eyeBlink,eyeRotation} = motion.uniforms;
    let left=false, right=false, blink=false;
    assert.match(motion.shader,/eyeGlance/);
    for (let i=0;i<720;i++) {
      const before=eyeGlance.value;
      motion.update(1/60,false);
      assert.ok(Math.abs(eyeGlance.value-before)<.2,style);
      left ||= eyeGlance.value < -.95;
      right ||= eyeGlance.value > .95;
      blink ||= eyeBlink.value.some(v=>v>.5);
    }
    assert.ok(left && right,style);
    if (style === "Spiral") assert.ok(eyeRotation.value>0);
    else if (style !== "Button") assert.ok(blink,style);
    motion.update(.02,true);
    assert.equal(eyeGlance.value,0);
    assert.equal(eyeRotation.value,0);
    assert.ok(eyeBlink.value.every(v=>!v));
  }
  assert.doesNotMatch(createEyeMotion("Boo").shader,/eyeGlance/);
});
