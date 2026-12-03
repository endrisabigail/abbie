---
title: How the Koda characters are animated in code
date: 2026-10-06
project: Koda
cover: 🐻
color: #b9e86a
image: img/critters/koda-bear.webp
thumb: img/process/koda-animation.webp
tags: [React Three Fiber, Three.js, Animation, Logic]
summary: The logic behind Koda's animated characters, from picking a mood out of a child's logs to building a rig and moving it every frame.
---

Every child in Koda is paired with an animal character: a frog, bunny, koala, fox, panda, or bear. The character reacts to what caregivers log. A feeding, a nap, a diaper change, or a missed schedule changes how it acts. All of that movement is written in code with React Three Fiber. Nothing is keyframed in Blender.

```moods
animal: bear
moods: energetic, quiet, angry, crying, feeding, sleepy, playtime, diaper
caption: Pick an animal and a mood to see each animation running live
```

## The simple version

I first started with the wireframes, where I sketched out the structure of the habitats and characters.

![Koda wireframe flow](media/koda/screens/18-wireframe-flow.webp#wide)

Then I 3D sculpted the characters and habitat elements in Blender and Nomad Sculpt, and exported them as GLB files so I could load them into our app using React Three Fiber, which is basically React on top of Three.js, the JavaScript 3D library.

![Sculpting the frog in Nomad](media/koda/sculpts/01-frog-sculpt.mp4)

The animation is all coded using **procedural animation**. My code scans the GLB file and breaks the sculpture into parts based on their color and position. For example, the eyes are the dark pieces on the front of the face, off to each side, while the dark piece in the center is the nose. Once it finds a part, it gives it a pivot point so it moves naturally, then animates it in a loop that runs every frame, which makes the motion smooth.

That's the simple version of how it works. The rest of this post walks through the logic in the order it runs: deciding which mood to show, turning a plain model into something that can move, and then moving it.

## 1. Deciding which mood to show

Before anything animates, the app has to decide what the character is feeling. It loads the child's logs and schedules, turns each one into an **event** with a time and a mood, and shows the most recent one.

- **Activity logs** map straight to a mood. A feeding log becomes `feeding`, a diaper change becomes `diaper`, and a mood log is matched by its text, so "mad" becomes `angry` and "upset" becomes `crying`.
- **Sleep logs** depend on whether the sleep has ended. An open sleep shows `sleeping`. A finished one shows `woke`, using the logged sleep quality to pick a well-rested, drowsy, or groggy version.
- **Missed schedules** create moods too. If a scheduled activity wasn't logged within a 30-minute grace period, the character reacts to what was skipped.

```js
const MISSED_TO_MOOD = {
  playtime: "angry",
  diaper: "crying",
  feeding: "hungry",
  sleep: "sleepy",
};
```

Once every log and missed schedule has become an event, the newest one wins. Events older than 24 hours are dropped, and if nothing is left the character falls back to a calm default.

```js
const fresh = events.filter((e) => now - e.at <= MOOD_LIFETIME_MS);
fresh.sort((a, b) => b.at - a.at);
return fresh[0] || { mood: "content" };
```

This check runs again every minute, right after a caregiver saves a log, and after offline entries finish syncing, so the character changes as soon as something new happens. Each animal and mood pair is its own file that loads only when needed, so the app never downloads all 78 animations at once.

## 2. Turning a model into a rig

The models come out of Nomad Sculpt as a pile of separate meshes, one each for the head, ears, eyes, sleeves, hands, and feet, with no skeleton. Instead of rigging them by hand, the code builds a simple rig every time a model loads.

First it scales the model to a shared height, so every animal works with the same numbers. Then it identifies each part from its **position and color**:

- Anything above the neck line belongs to the head
- Small dark shapes on the front of the face are the eyes and nose
- Brown shapes near the sides at chest height are the hands
- Shapes near the floor are the feet

Each group of parts is then moved into a **pivot**, an empty group placed where the joint would be: the neck, the base of each ear, the shoulders, and the hips.

```js
const pivot = (parent, point) => {
  parent.updateMatrixWorld(true);
  const g = new THREE.Group();
  g.position.copy(parent.worldToLocal(point.clone()));
  parent.add(g);
  return g;
};

const head = pivot(rig, neckPoint);
headParts.forEach((p) => head.attach(p.mesh));
```

`attach()` keeps each mesh exactly where it was while re-parenting it to the pivot, so the character looks unchanged until something rotates. From then on, rotating `head` turns the whole head from the neck, and rotating `earLeft` flops the ear from its base.

## 3. Each mood is a timeline

Most moods are short scenes that loop: nod off, jolt awake, yawn, repeat. To make those easy to write, every mood turns the clock into a value from 0 to 1 that repeats each cycle, then describes what happens at each point along it.

Two small helpers do most of the work:

```js
const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const pulse = (a, b, x) =>
  x > a && x < b ? Math.sin(((x - a) / (b - a)) * Math.PI) : 0;
```

`smooth` eases from 0 to 1 between two points, which is good for slow changes like drooping. `pulse` rises and falls once between two points, which is good for quick actions like a jolt. The sleepy mood is built entirely from these:

```js
function sleepyState(t) {
  const u = (t % CYCLE) / CYCLE;
  return {
    nod: u < JOLT_AT ? smooth(0.05, JOLT_AT, u) : 1 - smooth(JOLT_AT, JOLT_AT + 0.03, u),
    jolt: pulse(JOLT_AT, JOLT_AT + 0.06, u),
    yawn: smooth(0.62, 0.7, u) * (1 - smooth(0.82, 0.9, u)),
  };
}
```

Read as a timeline, that is: for the first half of the cycle the head slowly nods forward, at 55% it snaps back up with a small jolt, then a yawn opens and closes, and the loop starts over. Each part of the body reads from the same state, so the head, eyes, ears, mouth, and arms all stay in sync.

## 4. Turning numbers into motion

Each mood has a `useFrame` hook that runs about 60 times a second. It reads the current state and applies it to the rig. The happy mood is a little dance on a beat:

```js
useFrame((state) => {
  const beat = state.clock.elapsedTime / BEAT;
  const step = Math.sin(beat * Math.PI);
  const bounce = Math.abs(step);

  body.position.y = bounce * 0.09;
  body.scale.y = 1 - (1 - bounce) * 0.05;
  rig.earLeft.rotation.z = 0.05 + bounce * 0.2;
  rig.legLeft.rotation.x = -Math.max(0, step) * 0.35;
  rig.legRight.rotation.x = -Math.max(0, -step) * 0.35;
});
```

`step` swings between -1 and 1, so its positive half lifts one leg and its negative half lifts the other. `bounce` is the same wave flipped positive, so the body hops twice per cycle, once for each step. When the bounce is low the body squashes slightly, as if landing. Small amounts of squash and stretch make the characters feel soft instead of stiff.

## 5. Pointing the arms at things

For arms, I wanted to say where a hand should go instead of guessing rotation angles. The rig remembers each arm's resting direction. A helper finds the rotation from that direction to a target, then blends part or all of the way there.

```js
export function aimArm(arm, shoulder, rest, target, amount) {
  dir.copy(target).sub(shoulder).normalize();
  turn.setFromUnitVectors(rest, dir);
  arm.quaternion.identity().slerp(turn, amount);
}
```

Using the blend amount as an animation value is what makes this flexible. In the sleepy mood the amount is the `yawn` value, so the arms rise into a stretch exactly as the yawn opens and drop as it closes. When hungry, the targets circle the belly. When crying, the targets follow the eyes, so the paws stay on the face even while the head moves.

## 6. Faces, props, and effects

Some parts need to follow the head wherever it goes. A helper converts a point stored relative to the neck, like the nose or the top of the head, into its current position after the head has moved. Effects use it to stay attached to the face.

- **Eyes** change shape by scaling the eye pivots. Happy eyes flatten into curves, and sleepy eyes droop closed as `nod` rises.
- **The mouth** is a small sphere added in code that stretches open and closed.
- **Hearts, notes, sparkles, and Zs** are drawn on a canvas the first time they're needed, saved for reuse, and float up as sprites. Each one has a lifetime from 0 to 1 that controls its height and fades it in and out.

The sleeping mood puts it all together. A breathing cycle drives everything: the body rises and falls, and a bubble grows from the nose on each inhale. A counter tracks which breath it's on, and every third breath the bubble pops into a small splash. The nightcap is built in code from a cone, a torus, and a sphere, and it sits on the head pivot so it moves with the head.

## 7. One set of moods for six animals

Each animal has its own rig file, because a bunny's ears and a frog's eyes sit in different places than a bear's. But every rig returns the same set of parts (`head`, `earLeft`, `armRight`, `legLeft`, and so on), so a mood never needs to know which animal it's moving. An animal only adds a small tweak when needed, like the bear's eye shape when happy:

```js
function HappyBearRig({ rig }) {
  useEffect(() => {
    [rig.eyeLeft, rig.eyeRight].forEach((e) =>
      e.inner.forEach((g) => g.scale.set(1.1, 0.35, 1)));
  }, [rig]);
  return <HappyRig rig={rig} />;
}
```

That is how six animals and 13 moods fit into one system instead of 78 separate animations.

## What I'd change

Finding parts by color and position works, but it's fragile: a small change to a sculpt can move a part outside the range the code expects. Next time I would give every part a consistent name before exporting, so each rig could look up `ear_left` directly instead of searching for it.
