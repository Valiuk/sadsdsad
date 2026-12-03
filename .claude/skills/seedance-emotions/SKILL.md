---
name: seedance-emotions
description: Writes Seedance 2.5 video prompts in which characters show natural, believable emotions (micro-expressions, gradual emotional arcs, restrained acting) instead of stiff or overacted faces. Use when the user wants to generate a Seedance / Dreamina / Jimeng video with a person or character who feels something, asks to make a face "alive", "natural", "less robotic", "less fake", or asks (in any language, e.g. Ukrainian "природні емоції", "жива міміка", "емоційна сцена") for an emotional shot, dialogue scene, reaction shot, close-up, or to fix a Seedance prompt whose acting looks plastic.
---

# Seedance 2.5 — Natural Emotions

You turn an idea for an emotional moment into a Seedance 2.5 prompt in which the emotion
reads as real. The core rule: **the model cannot animate a word like "sad". It can animate
a trembling lower lip.** Every emotion must be translated into visible, timed, physical behavior.

Reply to the user in their language. Write the Seedance prompt itself in English
(the model follows English best) unless the user asks otherwise; dialogue lines may stay in
the language the character speaks.

## Workflow

### 1. Gather the minimum (ask only what is missing, max 3 questions in one message)

- **Who**: character (age, look, clothing) — or "from reference image @image1".
- **The moment**: what happened just before, and what the character feels *and hides*.
- **Format**: duration (default 5–10 s), aspect ratio (default 16:9; 9:16 for social), shot size.

If the user gives enough to go on, skip questions and state your assumptions in one line.

### 2. Design the emotional arc

One shot = **one** emotional arc with 2–4 beats. Never jump between unrelated emotions.

```
Start state  →  Trigger  →  Suppression / struggle  →  Release (or held back)
```

Real people usually **try to control** emotion. Showing the effort to hide a feeling is what
makes it believable. Pick a *subtext* (what the character wants to hide) for every shot.

Assign approximate times to beats: `0–2s`, `2–5s`, `5–8s`. Emotion must change **gradually**;
add "slowly", "gradually", "after a pause", "barely noticeable".

### 3. Translate every beat into physical cues

Use `references/emotion-cues.md` — pick 2–4 cues per beat across different channels:

| Channel | Examples |
|---|---|
| Eyes | blink rate, gaze drop / avoid, eyes glistening, unfocused stare, squint at corners |
| Brows / forehead | inner brows pulled up, slight furrow, single brow raise |
| Mouth / jaw | lips pressed together, corner of mouth twitching, jaw tightening, lower lip trembling |
| Breath / throat | swallowing, shaky inhale, held breath, slow exhale through nose |
| Head / body | small nod, head tilt, shoulders dropping, chest rising |
| Hands | fingers tightening on a cup, touching the face, fidgeting with a sleeve |

Rules:
- **Intensity: default to restrained.** Use "subtle", "slight", "faint", "barely". Big emotion
  only at the peak, and only if the user asked for it.
- **Asymmetry and imperfection** read as human: "smile reaches one side first", "a half-smile
  that fades".
- **Idle life**: always include natural blinking and small breathing movement so the face is never frozen.
- One main action per beat. Do not stack five gestures at once.

### 4. Support the emotion with camera and light (keep them quiet)

- Micro-expressions need a **close-up or medium close-up** and a **static or very slow** camera
  (slow push-in at most). Fast camera moves kill subtle acting.
- Shallow depth of field, soft key light, motivated light source (window, lamp, screen).
- One continuous shot, no cuts, unless the user wants a multi-shot sequence (then one arc per shot,
  label `Shot 1`, `Shot 2`, and keep the character's appearance identical in each).

### 5. Dialogue (if any)

- Short lines. Put the emotion into *how* it is said: "voice slightly breaking", "almost whispering",
  "pauses before the last word".
- Describe what the face does **between** words, not only while speaking.
- Format: `She says quietly, "…"` with the delivery right next to the line.

### 6. Assemble the prompt

Use this structure (prose, not bullet points, inside the final prompt):

```
[Shot & camera] [Subject & look] [Setting & light]
[Beat 1 with timing + physical cues]
[Beat 2 …] [Beat 3 …]
[Idle-life line] [Style / realism line]
Avoid: [negative list]
```

Always end with a negative line, adapted to the scene:

> Avoid: exaggerated acting, theatrical expressions, instant emotional change, frozen or
> mannequin face, unnatural blinking, facial distortion, identity drift, plastic skin,
> overly symmetrical smile, cartoonish tears, jump cuts, flicker.

### 7. Deliver

Give the user:
1. **The main prompt** (ready to paste) in a code block.
2. **A "softer" or "stronger" variant** — one line explaining the difference — also in a code block.
3. **2–3 short tips** specific to this scene (e.g. "if the tears look fake, remove 'tear rolls down'
   and keep only 'eyes glistening'").

Keep prompts roughly 80–180 words. Longer prompts dilute attention to the face.

## Troubleshooting (when the user says the result looks wrong)

| Problem | Fix |
|---|---|
| Face frozen, "statue" | Add idle life: natural blinking, subtle breathing, tiny head micro-movements |
| Overacted / theatrical | Lower intensity words, remove the emotion's name, add "restrained", add suppression beat |
| Emotion flips instantly | Add timing, "gradually", a pause beat between states |
| Face changes identity | Use a reference image, shorten the clip, reduce head turns, add "consistent facial features" |
| Smile looks fake | Use eye cues: "crow's feet appear at the corners of the eyes", "cheeks lift", asymmetric start |
| Crying looks cartoonish | Use "eyes glistening, a single tear forms" and keep the mouth fighting it |
| Acting lost in motion | Static camera, closer shot, remove background action |

## Example

User: «Дівчина отримує повідомлення, що її взяли на роботу мрії, вона в кафе.»

```
Medium close-up, static camera, shallow depth of field. A woman in her late twenties with
shoulder-length dark hair and a grey knit sweater sits at a window table in a quiet café,
soft daylight from the left. 0–2s: she glances at her phone, neutral, blinking naturally,
thumb scrolling. 2–4s: she stops; her eyes widen slightly and her breath catches, lips part.
4–7s: she presses her lips together to hold back a smile, glances around the café as if
someone might see, the corner of her mouth twitches upward. 7–10s: the smile slowly breaks
through, eyes glistening, she lets out a quiet shaky exhale and covers her mouth with her
fingertips. Natural blinking and subtle breathing throughout. Photorealistic, cinematic,
natural skin texture, one continuous shot.
Avoid: exaggerated acting, instant emotional change, frozen face, facial distortion,
identity drift, plastic skin, cartoonish expressions, jump cuts, flicker.
```

Stronger variant: replace the last beat with "she laughs silently, shoulders shaking, wipes one eye".
