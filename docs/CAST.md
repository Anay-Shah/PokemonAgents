# The cast — who's who in the lab

Everyone in the lab is a real FireRed/LeafGreen overworld sprite, pulled from
the **pret/pokefirered** decompilation. They walk in four directions with the
game's own animation frames.

---

## You

**Ash** — `red_normal`. FireRed's player character is Red; we call him Ash.

You're a **separate observer**, not tied to any session. You never appear in the
trainer count, you can't be talked to, and no Pokémon belong to you. You're just
the person walking around looking at everyone else's work.

WASD or arrows to walk, Space to talk, drag to orbit, wheel to zoom, **F** to
unlock the camera from yourself.

Movement is **camera-relative**: W is always away from you, whichever way the
camera is pointing.

---

## The trainers — one per session

Each live Claude Code session is a trainer standing at their own spot with their
party posted around them. A gold chevron bobs over their head so you can find
them at any zoom.

| Class | Sprite | Who gets it |
|---|---|---|
| **CHAMPION** | `blue` — **Gary** | The oldest running session |
| YOUNGSTER | `youngster` | |
| LASS | `lass` | |
| BUG CATCHER | `bug_catcher` | |
| SCIENTIST | `scientist` | |
| ACE TRAINER | `cooltrainer_m` | |
| HIKER | `hiker` | |
| BEAUTY | `beauty` | |
| POKéMANIAC | `poke_maniac` | |
| PICNICKER | `picnicker` | |
| CAMPER | `camper` | |

Class is picked from the session ID, so a terminal keeps its identity. The
CHAMPION title is **derived, not claimed** — it goes to whichever session has
been running longest, and hands over automatically when that one closes.

> `TRAINER_CLASSES` in `shared/src/species.ts` is **index-aligned** with
> `SHEET_FOR_CLASS` in `client/src/lab/people.ts`. Reorder one and you must
> reorder the other, and every name needs a real FRLG sprite to go with it —
> which is why SUPER NERD became POKéMANIAC.

---

## The residents

Permanent NPCs. They don't move, but they do turn to face you as the camera
orbits, and you can talk to all of them.

| Who | Sprite | Says |
|---|---|---|
| **PROF. OAK** | `prof_oak` | "Ah, there you are! Every POKéMON here is one of your agents at work." |
| **DAISY** | `daisy` | "Grandpa never stops working. You two have that in common!" |
| **LAB AIDE** ×2 | `scientist` | Explain the shelves and the ball table |

Daisy is Oak's granddaughter. She's here because Gary became the CHAMPION
trainer, which made the old rival NPC a duplicate of himself.

Positions live in `NPCS` in `client/src/lab/labMap.ts`.

---

## How the sprites work

**16×32 frames in a horizontal strip**, following the game's own convention:

```
frame 0 = stand south (front)     walk south: 3, 0, 4, 0
frame 1 = stand north (back)      walk north: 5, 1, 6, 1
frame 2 = stand west  (side)      walk west:  7, 2, 8, 2
east = west, horizontally mirrored — the game has no separate east art
```

Some sheets carry a tenth frame beyond this set, so never assume the count is
nine. Index by the tables in `overworldSprites.ts` and ignore the remainder.

### Four directions, a camera that spins

Sprites only exist facing four ways, but the camera orbits freely. The frame is
therefore chosen from the heading **relative to the camera** — walk away from
the viewer and you see a back, however the camera is rotated. Standing NPCs get
the same treatment, or they'd all face the same way from every angle.

This is the standard HD-2D approach. `facingFor()` in `overworldSprites.ts`.

### Why sprites lean back

Characters aren't strictly upright. They tilt back to meet the camera's
elevation, pivoting at the feet so they stay planted.

Without it they look squat and wrong: the camera sits about 46° above the floor,
and an upright plane viewed from there is foreshortened to roughly two-thirds
its height. The old hand-drawn 16×24 sprites were square enough to hide it; at a
true 16×32 it was glaring. `TILT_TOWARD_CAMERA` in `sprites.ts` controls how
much — 1.0 would face the camera exactly and never distort, but sprites then
read as floating cards rather than things standing in a room.
