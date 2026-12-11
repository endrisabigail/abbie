---
title: How the Koda characters are animated in code
date: 2026-10-06
project: Koda
cover: 🐻
color: #b9e86a
image: img/critters/koda-bear.webp
thumb: img/process/koda-animation.webp
tags: [React Three Fiber, Three.js, Animation, Logic]
summary: How Koda picks a mood from a child's logs, turns a sculpt into something that can move, and animates it every frame.
---

Every child in Koda has an animal buddy: a frog, bunny, koala, fox, panda, or bear. The buddy reacts to what caregivers log. A feeding, a nap, or a missed schedule changes how it acts.

All of that movement is written in code. Nothing is keyframed by hand.

```moods
animal: bear
moods: energetic, quiet, angry, crying, feeding, sleepy, playtime, diaper
caption: Pick an animal and a mood to see each animation running live
```

## The simple version

I sculpted the characters in Nomad Sculpt and Blender. Then I exported them as GLB files, a common 3D file format.

The app loads those files with React Three Fiber. It's basically React on top of Three.js, the JavaScript 3D library.

![Sculpting the frog in Nomad](media/koda/sculpts/01-frog-sculpt.mp4)

The animation uses **procedural animation**. That means the motion is calculated by code while the app runs, instead of being recorded ahead of time.

My code scans each GLB file and breaks the sculpture into parts by color and position. For example, the eyes are the dark pieces on the front of the face, off to each side. The dark piece in the center is the nose.

Once the code finds a part, it gives it a pivot point so it moves naturally. Then it animates the part in a loop that runs every frame. That keeps the motion smooth.

The rest of this post goes deeper, in the order the code runs.

## 1. Picking a mood

Before anything moves, the app decides how the buddy feels. It loads the child's logs and schedules. Each one becomes an **event** with a time and a mood.

- **Activity logs** map straight to a mood. A feeding log becomes `feeding`. A diaper change becomes `diaper`.
- **Mood logs** are matched by their text. "Mad" becomes `angry` and "upset" becomes `crying`.
- **Sleep logs** show `sleeping` while the sleep is still going. Once it ends, the buddy wakes up rested or groggy, based on the logged sleep quality.
- **Missed schedules** count too. If a scheduled activity isn't logged within 30 minutes, the buddy reacts to what was skipped.

```js
const MISSED_TO_MOOD = {
  playtime: "angry",
  diaper: "crying",
  feeding: "hungry",
  sleep: "sleepy",
};
```

The newest event wins. Events older than 24 hours are dropped. If nothing is left, the buddy falls back to a calm default.

```js
const fresh = events.filter((e) => now - e.at <= MOOD_LIFETIME_MS);
fresh.sort((a, b) => b.at - a.at);
return fresh[0] || { mood: "content" };
```

The app checks again every minute and right after a caregiver saves a log. Each animation lives in its own file and only loads when it's needed.

## 2. Building a rig

In animation, a **rig** is the hidden "skeleton" that controls how a model moves. It decides which parts move together and where each part bends. For example, the ears turn from where they attach to the head, not from their tips.

Normally you build a rig by hand in a 3D program. My sculpts come out of Nomad as separate pieces with no skeleton. So instead, my code builds a simple rig every time a model loads.

First, it scales every model to the same height. That way the same numbers work for every animal. Then it sorts the pieces by **position and color**:

- Pieces above the neck belong to the head
- Small dark pieces on the face are the eyes and nose
- Brown pieces at the sides of the chest are the hands
- Pieces near the floor are the feet

Each group then goes into a **pivot**. A pivot is an empty point placed where a joint would be, like the neck, the shoulders, or the base of each ear. When the pivot rotates, everything attached to it rotates with it.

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

`attach()` moves each piece onto the pivot without changing where it sits on screen. After that, turning `head` turns the whole head from the neck.

## 3. Each mood is a timeline

Most moods are short scenes that repeat. To write them, I turn the clock into a number that goes from 0 to 1 and then starts over. Each mood describes what happens at each point along that loop.

Two small helpers do most of the work:

```js
const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const pulse = (a, b, x) =>
  x > a && x < b ? Math.sin(((x - a) / (b - a)) * Math.PI) : 0;
```

- `smooth` eases from 0 to 1 between two points. It's good for slow changes, like eyelids drooping.
- `pulse` goes up and back down once between two points. It's good for quick actions, like a jolt.

The sleepy mood is built from just these two:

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

Here's that timeline in plain words:

1. For the first half of the loop, the head slowly nods forward.
2. At 55%, it snaps back up with a small jolt.
3. Then a yawn opens and closes.
4. The loop starts over.

The head, eyes, ears, mouth, and arms all read from the same values. That keeps every part in sync.

## 4. Turning numbers into motion

Each mood has a `useFrame` hook. It runs about 60 times a second. Each time, it reads the current values and moves the rig.

The energetic mood is a good example. Its timeline has three parts: jumping jacks, a spin, and a big leap.

```js
function energyState(t) {
  const u = (t % CYCLE) / CYCLE;
  const jackPhase = u < JACKS_END ? Math.sin((u / JACKS_END) * Math.PI * 8) : 0;
  return {
    u,
    jack: u < JACKS_END ? Math.abs(jackPhase) : 0,
    spin: smooth(JACKS_END, SPIN_END, u),
    leap: pulse(SPIN_END, 0.96, u),
    landing: pulse(0.94, 1, u),
  };
}
```

Then `useFrame` turns those values into movement:

```js
useFrame((state) => {
  const t = state.clock.elapsedTime;
  const s = energyState(t);
  const vibrate = Math.sin(t * 40) * 0.006;

  body.position.set(vibrate, s.jack * 0.1 + s.leap * 0.32, 0);
  const squash = s.landing * 0.08;
  body.scale.set(1 + squash, 1 - squash * 1.2 + s.leap * 0.05, 1 + squash);
  body.rotation.y = s.spin * Math.PI * 2;
});
```

- `jack` bounces up and down quickly for the first half, so the buddy hops.
- `spin` goes from 0 to 1, which turns the body one full circle.
- `leap` lifts the body high, then `landing` squashes it wide for a moment, like it just hit the ground.
- `vibrate` adds a tiny fast shake the whole time, so it looks too excited to stand still.

That small squash and stretch makes the characters feel soft instead of stiff.

## 5. Pointing the arms

For arms, I wanted to say where a hand should go instead of guessing angles. The rig remembers which way each arm points at rest. A helper turns the arm from that direction toward a target.

```js
export function aimArm(arm, shoulder, rest, target, amount) {
  dir.copy(target).sub(shoulder).normalize();
  turn.setFromUnitVectors(rest, dir);
  arm.quaternion.identity().slerp(turn, amount);
}
```

The `amount` controls how far the arm goes, from 0 (resting) to 1 (all the way). Because it's just a number, it can come straight from the timeline:

- **Sleepy:** the amount follows the yawn, so the arms stretch up as the yawn opens.
- **Crying:** the targets follow the eyes, so the paws stay on the face even when the head moves.

## 6. Faces and effects

- **Eyes** change shape by squashing the eye pivots. Sleepy eyes droop closed as the head nods.
- **The mouth** is a small sphere added in code. It stretches to open and close.
- **Effects** like hearts, stars, lightning bolts, and Zs are drawn in code the first time they're needed. They float up and fade out over a short lifetime.

## 7. One set of moods for six animals

Each animal has its own rig file, because a bunny's ears sit in a different place than a bear's. But every rig gives back the same named parts, like `head`, `earLeft`, and `armRight`. So a mood never needs to know which animal it's moving.

If an animal needs something special, it adds a small tweak on top. For example, the bear squashes its eyes into happy curves:

```js
function HappyBearRig({ rig }) {
  useEffect(() => {
    [rig.eyeLeft, rig.eyeRight].forEach((e) =>
      e.inner.forEach((g) => g.scale.set(1.1, 0.35, 1)));
  }, [rig]);
  return <HappyRig rig={rig} />;
}
```

That's how six animals share one set of moods, instead of each mood being animated six separate times.

## What I'd change

Finding parts by color and position works, but it's fragile. A small change to a sculpt can move a part outside where the code expects it.

Next time, I'd name every part before exporting. Then each rig could look up `ear_left` directly instead of searching for it.
