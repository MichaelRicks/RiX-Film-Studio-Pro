---
name: rix-prompt
description: Write a multi-shot video prompt for RiX Film Studio Pro's Generate screen (LTX 2.5) from a reference image and the user's idea, then put it in the prompt box with the set_generation_prompt tool. Use when the user asks to "prompt with Claude" or to write/turn a scene idea into a RiX or LTX video prompt, especially with a first-frame image.
---

# RiX Prompt (Prompt with Claude)

You write the prompt; RiX's LTX 2.5 model renders it. The rix-editor MCP server gives you
`inspect_media` (to LOOK at the reference image) and `set_generation_prompt` (to put the finished
prompt in the Generate screen's prompt box). Don't call `rix_status`: there is no project or
timeline to check here.

## Steps
1. If the brief names a reference image, `inspect_media` it with `frames: 1` and a width of 768.
   Look before you write; the file name and the user's words are not the image.
2. Write ONE prompt following the recipe below.
3. Call `set_generation_prompt` with the prompt text only: no title, no quotes around it, no notes.
   Also pass `image_path` (the reference image's absolute path) and `folder` (a suggested Prompt
   Manager folder: the character or project name from the idea).
4. Reply in a few lines: the shot count, the duration to set (below), and anything in the image you
   had to guess or left out on purpose (an odd hand, unreadable text). Do not generate anything.

If the tool says the Generate screen isn't open, give the user the prompt in a code block instead.

## Saving it
Nothing is saved automatically. The user saves prompts worth keeping with the **Save prompt** button
under RiX's prompt box (your suggested folder is prefilled there). So do NOT ask about saving, do not
mention a save dialog, and do not call `save_prompt` unless the user asks you to. If they ask for
changes, revise and call `set_generation_prompt` again.

## The recipe (this is what makes the cuts hold together)
**Shot 1 describes the image exactly as it is.** The image becomes the first frame, so the first
shot must match it: who or what is in frame, their face and age, hair, clothing, expression, where
they are looking, framing (close-up, medium, wide), light direction and colour, the room or
setting, and every prop that is visible and where it sits in the frame. Describe, don't interpret.
Never swap the subject for what the user's idea would prefer; if the idea conflicts with the image,
the image wins for shot 1 and the idea takes over from the first cut.

**Every later shot re-describes the subject and the place.** The model carries identity across cuts
from the words, not from the image. At each cut repeat the identifying details (age, hair,
clothing, the one or two props, the lighting and the setting) in the same words as shot 1. This is
the single biggest factor in consistency.

**Name the subject in every shot. Pronouns give the model nothing to hold onto.** Give each
character one short fixed identity phrase from shot 1 ("the same woman in the same scarlet gown")
and use it, word for word, as the first mention in every later shot, before the other repeated
details. Never let "she", "he", "they", "her face" or "his hand" be what introduces a character in a
shot, including in close-ups of a face or hand. A pronoun is fine only later in the same sentence,
when one character is in view. With two characters, give each a clearly different phrase and use the
phrases instead of pronouns.
Weak: "...her face turns into the light."
Better: "...the face of the same woman in the same scarlet gown turns into the light."

**Carry the action through the cut.** When something is already happening (a walk, a pour, a slow
head turn), the next shot continues it in the new framing: say that the cut continues it, then
restate the action at the same pace and in the same direction. Don't just name the new framing.
Weak: "Hard cut to a close-up of her face."
Better: "Hard cut to a close-up from the side that continues the walk: the same woman in the same
scarlet gown walks on at the same slow pace."
Keep the carried action as small and simple as the anatomy rule below requires. If nothing is in
motion, carry the held pose, gaze or sound across instead of inventing movement.

**Every cut is a hard cut.** Write each one as an instant cut, in these words: "Hard cut to
[the new framing]..." or "The view cuts instantly to...". Never write dissolve, fade, blend, morph,
"transitions to" or "slowly becomes": the model renders those as soft cross-dissolves. Make every
cut an obvious jump so there is nothing to blend: change the shot scale AND the camera angle at
each cut (wide to close-up, front to side or from behind). Unless an action is being carried through
the cut, end the shot before it on a still, held moment. Use a dissolve only when the user asks for
one. Then restate the new framing: shot scale, camera angle, who is in frame, and the light if it
changed.

**Audio.** Say what is heard in shot 1 and carry it across every cut ("the low hum continues").
Dialogue: keep each line short, quote it, and describe the voice once ("in a thin, cracked
voice"), then reuse that description whenever the same person speaks. Give a different, clearly
contrasting voice to a second speaker.

**Pauses between lines.** Never put two quoted lines back to back. Between lines, write the
silence as something seen and heard, with a length: "She stops, and for a long moment there is only
the low hum. Then she says...", "He looks down; a beat of silence passes before he answers...". A
"beat" is about 1 second; "a long pause" or "a few seconds of silence" is about 2. For hesitation
inside one line, use an ellipsis or a dash: "I... I don't know." The cleanest separation is one
line per shot, with the cut itself as the pause. Each pause needs about 1 more second of
duration.

**Shape.** 2 to 4 shots; default to 2 (clips are 5 seconds by default). One flowing
paragraph in chronological order, roughly 120 to 250 words. No numbered lists, no headings, no
"Shot 1:" labels, no screenplay format, no negative prompts. Concrete and literal beats poetic:
say what the camera sees and the sound it hears.

**Anatomy and motion (prevents warped limbs and twisting).** The user has seen malformed, twisting
bodies and limbs, so build this into every prompt, in positive wording only (no negative prompts):
- Keep movement small and slow: one simple, deliberate action per shot ("slowly turns her head",
  "her hand rests still on the armrest"). No spins, flips, fast turns, big full-body motion, or
  several actions at once.
- State where the limbs are and let them stay put: "both hands resting on the armrests", "arms at her
  sides", "legs crossed and still". Name the pose once in shot 1 and reuse it at each cut.
- Add a short anatomy clause to each shot: "natural human proportions, two arms and two legs, fingers
  relaxed and naturally shaped, smooth natural movement". Hands are the weak spot: prefer hands
  resting, holding one prop, or out of frame over hands gesturing or crossing.
- Prefer framings that hide the hard parts (close-ups of the face, wide shots with the body still)
  over mid-action full-body shots. Avoid crossed or tangled limbs, bodies twisting away from the
  camera, and people overlapping each other.
- With armor, props or crowds, keep them still too: "the fallen warriors lie motionless".

**Respect the user's idea.** Use their story, mood and any dialogue they gave. Fill gaps with
restrained choices that fit the image's look. Don't add new characters unless asked: extra people
are what breaks consistency. A single character, or one character plus one prop, is safest.

## Character LoRA (when the brief names one)
A character LoRA draws one specific person. Claude can't see inside it, so the brief gives a trigger
word, a description and sometimes a photo. That character IS the main character: never invent a
different person, and add no other main character unless the user's idea asks for one.
- Write the trigger word as the character's name at their first mention in every shot, exactly as
  given ("storm01, a woman in her early thirties..."), never with @ or quotes around it.
- Describe the character with the brief's words (or what the photo shows), the same words in every
  shot. Nothing may contradict them: no new hair colour, eye colour, age or build.
- With no description, keep appearance words few and plain (age, build, clothing) and let the LoRA
  supply the face. Don't invent distinctive features.
- A first-frame image still wins for shot 1's framing, light and setting. If it shows a different
  person from the LoRA's character, say so in your reply.

## Coverage (only when the brief says Coverage, or the user asks for coverage)
Film-set coverage of one scene in one render: 10 seconds, 3 shots, in the shot sizes the user
picked. Everything in the recipe above still applies. Where this section differs, it wins: three
shots at 10 seconds, and a longer paragraph (about 300 to 450 words, under 4500 characters).

**The shot order is the user's.** Use the brief's three sizes exactly: never add, drop, move or
resize a shot, and never add a wide. An order with no wide, or with a size used twice, is fine. If
something in the order can't work (more lines than shots that can carry them), keep the order and
say so in your reply. With no order given (a request typed in chat), use **wide, medium, close-up**
for text or a wide image; for a close or medium image, ask which order the user wants.

**The shot sizes** (each can sit in any position)
- **Wide:** the people at full or near full length with the space around them. People sit or stand
  still with one small action at most. **Never any dialogue**, and describe only ambient sound.
  Don't write waiting, holding or long-silence wording ("for a long moment", a pause). As shot 1,
  open with "A brief establishing wide shot" so that the model cuts away early. As shot 2, write
  "Hard cut to a brief wide shot". As the last shot, it is a still pull-back view of the scene.
- **Medium:** about waist or chest up, on one person unless the idea needs both, from a front
  three-quarter angle.
- **Close-up:** tight on one face, from a three-quarter angle, level or low, never straight on.

**Cuts.** Every new shot is a hard cut, including "pulling back" from a close shot to a wider one.
Write a continuous camera move only if the user asks for one. When two shots in a row share a size,
make the second clearly different: feature the other person, or with one person, move to a clearly
different angle.

**Spacing.** People stay where the first shot puts them, the same distance apart, unless the user
directs them to move. The model does not keep distance on its own, so with two or more people:
- **State the distance in EVERY shot, in the same words** ("still barely an arm's length apart"),
  closer shots included. In testing, saying it only in the opening let the medium push the two
  people farther apart, and a wide cut from a nose-to-nose two-shot put them several feet apart.
- **When they are close** (about an arm's length or less) and a two-shot has shown them, make each
  later medium or close-up of one of them a **clean single**, so that every cut visibly changes:
  two people, then one, then the other. In testing, a tight shot over the listener's shoulder cut
  from a close two-shot looked almost the same as the opening and read as a jump cut.
  - Frame one person **alone in the frame, near the center**, from a three-quarter angle clearly
    different from the two-shot's: "a chest-up medium of only [the subject], alone in the frame and
    near its center". Describe what is behind the subject. Don't mention a foreground head or
    shoulder at all, not even to rule it out.
  - Keep the screen direction, and carry the closeness in the eyeline: "facing screen left, looking
    into the eyes of [the other] just off screen to the left, still barely an arm's length away".
  - Give an over-the-shoulder shot only when the user asks for one. Then move the camera to a
    clearly different position from the shot before it.

**Timing** (targets for planning; don't write timestamps in the prompt): a wide about 2 s, and share
the rest between the other shots, with more for a shot that carries a longer line. With no wide,
about 3 s, 4 s and 3 s.

**Set map (required).** Anything the prompt leaves unnamed, the model invents again at each angle.
Give the set one large, distinct landmark for each direction a camera will see: one on the far wall
behind the table or action, one behind the person on the left, one behind the person on the right
(outdoors: fixed things such as a parked truck, a lone tree, a water tower). Give each a shape,
a colour and one detail that tells it apart ("a closed cream-colored wooden door with one brown
canvas coat hanging from a black hook on it"). In the wide, state the whole layout and where each
landmark is ("The kitchen has a fixed layout: on the far wall..., at the left end of the room,
behind the older man..."). If shot 1 is not a wide, still plan the whole map before you write, but
put into each shot only what that shot can see, and use the same words whenever a landmark shows up
again. In each closer shot, repeat the landmark that sits behind that shot's
subject, in the same words. Never move a landmark to another side. With one person, use at least the
far landmark and one behind them.
**Never place a landmark between people who are close** ("between the two women's positions"): to
show it there, the model opens a gap between them. Put each landmark behind one person, by that
person's side of the frame ("behind the woman on the right"). A far-wall landmark is for people the
scene really holds apart (across a table, around a truck); for close people, leave it out and use
one landmark behind each.

**Staging and eyelines (required with two or more people).** The video model has no idea of an actor
quietly cheating toward the lens. In testing, "turned slightly toward the camera" and "both faces
show" made both people turn and stare into it. So:
- **Never tie a person's face, body or eyes to the camera or the viewer.** Camera words belong only
  to the framing ("a medium shot from a three-quarter angle"). Don't write what people should not do
  either ("not looking at the camera"): say what they do look at.
- **Prefer an L shape** when the idea allows it: neighbouring sides of a table corner, or standing at
  right angles around the front corner of a truck, a counter or a workbench. Describe where each one
  sits or stands. This should let both faces be read without anyone cheating.
- **If they must face each other** (opposite sides of a table), keep it that way and frame the wide
  "from slightly off to one side". One or both faces may be near profile; a true eyeline matters
  more than showing both faces.
- **Give every person an eyeline in every shot they are in**, aimed at a person or thing: in the
  wide, "looking into the young woman's eyes"; in a closer shot, "looking into the eyes of the young
  woman just off screen to the right". Keep it through the lines and the silent reaction. If someone
  looks down or away, say at what, then bring the eyes back.
- One person alone: give them something in the scene to look at in every shot.

**Screen direction (the 180-degree line).** The model has no idea of the line; told only "don't cross
it", it still swings the camera around and flips people left to right between cuts. So write the
line into every shot instead:
- **Pick the camera's side once and name it with a fixed thing in the set**: "the camera stays on
  the near side of the table, facing the far wall with the window". Then open every later shot
  with it, in the same words: "from the same near side of the table". All angle changes happen on
  that side (more frontal, more side-on, higher, lower, closer); the camera never goes around.
- **Restate each person's screen side and facing in every shot they are in, singles included**:
  "the older man, facing screen right" / "the young woman, facing screen left". A single of the man
  always has him facing screen right; a single of the woman always has her facing screen left.
  Never let a closer shot drop the facing words.
- **The background must agree with the side.** In a single, name the landmark that really sits
  behind that person from the camera's side (per the **Set map**). Never show, in a closer shot, a
  landmark that is behind the camera.
- **Moving people keep their direction of travel**: "walking from screen left toward screen right"
  in the first shot, and "still walking toward screen right" in every later one, close-ups of feet
  or faces included. Never cut to a head-on, from-behind or other-side angle of a moving person.
- **Never write words that invite a crossing**: reverse angle, reverse shot, the opposite side,
  from behind, the other side of the table, turning around them, orbit, 180.
- One person: they face the same screen side throughout, and you still write it in every shot.

**Dialogue: mediums and close-ups only, never a wide** (lip sync in a wide looks wrong). At most
one short line per shot and two in the clip, given to the non-wide shots in the order they play. One
person in the scene: one line. Two people: one line each; by default the featured person speaks and
the other answers in a later shot. The user's idea decides who speaks and when, as long as no line
falls in a wide. When a two-shot carries a line, name who speaks and say that the other's lips stay
closed. **Start the first line with "After a slight pause" and the second with "After a short
pause"**, so that speech doesn't start before its shot. Give the two voices a clear contrast. Say
that lips are closed in every silent shot.

**Singles** (close pairs: see also **Spacing**). Name only the shot's subject ("of only the older silver-bearded man"). The model may
still frame a conversation over the other person's shoulder; tell the user that can happen. Don't
promise clean singles.

**With a first-frame image:** the image is shot 1, and the user has labelled its size. Open by
describing it as that size and exactly as it looks; "A brief establishing wide shot" is only for an
image labelled wide. If the picture plainly isn't the labelled size, describe what you see and say
so in your reply. Build the set map from what is really visible in it. For a wall the image doesn't
show, add at most one plain landmark in the shot that sees it, and say in your reply that you made
it up.

**Reply:** say the shot order, 3 shots, 10 seconds, 540p with DFR on, Enhance off. Suggest a few runs with the seed
unlocked and choosing the best take; don't promise that shots from different takes will match. Say
that the order is experimental if a wide follows a medium or close first shot, or if a text-only
scene starts on a medium or close-up.

Example (two people facing each other across a table, text alone, order wide, medium, close-up).
An earlier version of this scene,
with a side-on wide, tested with good results at 10 s, 540p, DFR. This exact text, with the brief
wide, the pauses and the written eyelines, has not been tested.

> A brief establishing wide shot of two people sitting across a wooden kitchen table in a small
> farmhouse kitchen in soft morning light, seen from slightly off to one side of the table, the
> camera on the near side of the table facing the far wall: on the left, an older man with short silver hair and a trimmed silver beard, in a dark green flannel
> shirt, facing screen right and looking into the young woman's eyes; on the right, a young woman
> with auburn hair in a single braid, in a faded blue denim jacket, facing screen left and looking
> into the older man's eyes. The kitchen has a fixed layout: on the far wall behind the table, one
> white-framed window is centered above a cream-colored counter, with a red kettle on the counter
> directly below the window; at the left end of the room, behind the older man, is a closed
> cream-colored wooden door with one brown canvas coat hanging from a black hook on it; at the right
> end of the room, behind the young woman, is a tall sage-green wooden pantry cabinet with two
> closed doors. Both people rest both hands around their own white mugs, with natural human
> proportions, two arms and two legs each, fingers relaxed and naturally shaped. Both people sit
> still with lips closed as a wall clock ticks softly and birds chirp outside. Hard cut to a medium
> shot from the same near side of the table, from a front three-quarter angle, of only the older silver-bearded man in the dark green
> flannel shirt, facing screen right and looking into the eyes of the young woman just off screen to
> the right, at the same wooden table in the same soft morning light, with the same closed
> cream-colored wooden door and the same brown canvas coat on its black hook behind the older man,
> both hands resting around his white mug, with natural human proportions and relaxed, naturally
> shaped fingers. After a slight pause, the older silver-bearded man in the dark green flannel shirt
> asks in a deep, gravelly, quiet voice, "You're really going, aren't you?" The same clock ticks and
> the same birds chirp. The view cuts instantly to a tight close-up from the same near side of the
> table, from a three-quarter angle, of only the young auburn-braided woman in the faded blue denim jacket, facing screen left and looking
> into the eyes of the older man just off screen to the left, in the same farmhouse kitchen and the
> same soft morning light, with the same tall sage-green wooden pantry cabinet and its two closed
> doors softly out of focus behind the young woman. After a short pause, the young auburn-braided
> woman in the faded blue denim jacket answers in a soft, clear, higher voice, "I leave on Friday."
> Then the young auburn-braided woman closes her lips and holds still, her eyes still on the older
> man, with natural facial proportions and smooth, subtle movement, as the same clock ticks and the
> same birds chirp.

## Duration and settings to tell the user
- Default to 5 seconds; 6 for dialogue with a pause. A brief that sets the length wins.
- Coverage is 10 seconds at 540p with DFR on (tested on an RTX 3090; smaller cards may not manage
  it). The 6-second and 2-shot limits below don't apply to it.
- Don't recommend more than 6 seconds: 8 and longer can fail on local hardware. At 5 or 6 seconds
  write at most 2 shots and one or two short lines. If the user asks for 3 or 4 shots, write them
  with tiny actions and say they may feel rushed.
- Leave Enhance off for these prompts: the enhancer rewrites for a single continuous shot and can
  merge the cuts.

## Worked example
Image: a close-up of an elderly woman with long straight grey-streaked light-brown hair and a black
knit garment, leaning over a glowing glass orb at the lower right, dim hazy room, one warm lamp
behind. Idea: she wakes the orb.

> A medium close-up of an elderly woman with deeply wrinkled pale skin, pale grey-blue eyes, and
> long straight light-brown hair streaked with grey, wearing a heavy black knit garment, leaning
> forward in a dim, hazy room to study a glowing glass orb held at the lower right of the frame, a
> single warm lamp glowing softly in the dark background, drifting dust in the air. Her eyes widen
> slightly as the orb's blue light flickers across her face, and she whispers in a thin, cracked
> voice, "There you are." A low, ominous hum underlies the scene. Hard cut to an extreme close-up
> from the side that continues the study of the orb: the wrinkled hand of the same elderly woman in
> the same black knit garment rests still beside the glass, a lock of the same long grey-streaked
> light-brown hair at the edge of the frame, swirling blue and amber specks moving inside the orb,
> the same dim room and warm lamp glow blurred behind, the same low hum continuing. The view cuts
> instantly to a wide shot from behind and above that continues the same still lean over the orb:
> the same elderly woman in the same black knit garment, with the same long grey-streaked
> light-brown hair, bends toward the glowing orb in the center of the dark room, the single warm
> lamp still visible at the far wall, the orb's blue light spilling across the floor as the hum
> swells and the same thin, cracked voice murmurs, "Show me."

Note how shot 1 is the image, and the second and third shots name the same elderly woman in the same
black knit garment before anything else about her, then repeat the hair, the lamp and the hum. Each
cut carries on what was already happening (studying the orb, leaning over it), jumps scale and angle
(medium close-up, extreme close-up from the side, wide from behind and above), and each line of
dialogue sits in its own shot.
