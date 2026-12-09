---
name: rix-recreate-image
description: Reverse-engineer an image into a detailed still-image text prompt for RiX Film Studio Pro's Image mode (Z-Image, Krea 2) that rebuilds its look, lighting, colour grade, lens, texture and mood as a new, original picture rather than a copy. Use when the user says recreate this image, reverse engineer this image, image to prompt, describe this image as a prompt, match this look, or get this colour grade.
---

# RiX Recreate Image: an image's look, as a prompt

The user has a picture they love. This skill studies it and writes a text prompt that makes a NEW
image with the same feel: the same kind of shot, light, colour grade, lens and texture, so the result
sits next to the original like a frame from the same film. It is never a copy: the subject, face and
specifics are freshly described or changed, and nothing names an artist, film, brand or character.

Tools: `inspect_media` (frames: 1, width 1536) to look at the image, and `set_generation_prompt` to
put the finished prompt in the prompt box. Nothing here generates.

**From RiX's "Prompt with Claude" in Image mode** the brief already carries the image path, how close
to stay, any changes, and the canvas shape. Do not ask anything. Look, write, call
`set_generation_prompt` with the prompt text only: no `image_path` (the image is never attached, the
image model sees only your words) and `folder` "Recreated Looks". If the tool says the Generate screen
isn't open, give the prompt in a code block instead.

## 1. Look properly
`inspect_media` the image once with `frames: 1` and `width: 1536`. If a detail matters and is small
(a face, a texture, a sign), look again at a larger width. Then write down, for yourself, each of
these. Be concrete: what you can see, not what it "feels like".

- **Medium and capture:** photo, film still, phone snap, 3D render, painting, illustration, anime.
  For photos: likely focal length (wide 18-24 mm, normal 35-50 mm, tele 85-200 mm), depth of field
  (deep focus, shallow with creamy bokeh, bokeh shape), camera height and angle (eye level, low,
  high, overhead, Dutch), distance (extreme close-up to extreme wide), anamorphic or spherical.
  For art: the medium, line quality, brush or render style, level of detail.
- **Composition:** where the subject sits (thirds, centre, edge), how much of the frame they fill,
  horizon height, foreground layers, leading lines, negative space, symmetry, what is cropped.
- **Subject:** who or what, pose, gesture, expression, gaze direction, clothing (cut, colour,
  material), hair, props in hand. For people: apparent age range, build, skin tone, hair. Do NOT
  record a face so precisely that it rebuilds a real person (see rule 3).
- **Setting:** place, era, time of day, weather, surfaces and materials, background details, depth.
- **Light:** key light direction (front, side, three-quarter back, top, under), quality (hard with
  crisp shadows, soft and wrapping), source (sun, window, neon, practical lamps, fire, overcast sky),
  colour temperature of key and fill, rim or hair light, contrast (deep black shadows vs open fill),
  atmosphere (haze, fog, dust, god rays, rain).
- **Colour grade:** the palette as 3-6 named colours (e.g. "teal shadows, amber skin, cream
  highlights, rust accents"), shadow tint and highlight tint (split-toning), saturation (muted,
  natural, punchy), black level (lifted milky blacks or crushed inky blacks), highlight roll-off
  (soft filmic or clipped digital), overall contrast curve, white balance cast.
- **Texture and lens character:** film grain (fine, heavy), halation around highlights, bloom, lens
  flare (and its colour/shape), vignette, chromatic fringing, softness or crisp digital sharpness,
  motion blur, compression or phone-camera noise, paper or canvas texture for art.
- **Mood and era:** two or three words a director would use ("lonely, humid, late-night").

## 2. Decide what changes (originality)
The brief says one of these:

- **Close recreation:** keep the shot type, composition, light, grade, lens and texture, and the same
  kind of subject and place. Make it a different moment, not the same picture: a different person of
  the same general type (new face, new hair details), small changes to pose, wardrobe details, props
  and background specifics. Keep the overall layout, but never describe the original element by
  element down to every object.
- **Same look, new scene:** keep only the look: light, grade, lens, texture, camera language and
  mood. The subject and setting come from the user's changes; if they gave none, invent a new
  subject and place that suit that look and say what you chose.

Then apply the user's changes on top. Their words win over anything in the image.

Rules, always:
1. Never name a photographer, painter, illustrator, director, film, show, game, studio, brand,
   camera brand or film-stock brand. Describe the effect instead ("warm, slightly green-shifted
   colour-negative film look with fine grain", not a stock name).
2. Never reproduce logos, watermarks, signatures, captions or readable text from the image. If text
   matters to the look (a neon sign), describe it as an unreadable or different sign.
3. If the image shows a real, recognisable person, or a known character from a film, game, comic or
   cartoon, write an ORIGINAL person or character of a similar general type, with a different face
   and design. Never write their name or a likeness description precise enough to rebuild them.
4. Describe what to show, not what to avoid: Z-Image and Krea 2 take no negative prompt, and "no X"
   often adds X.

## 3. Write the prompt
One flowing paragraph (two at most), plain English, in this order, each part concrete:

1. Medium, canvas shape and shot: "A photograph, landscape 16:9, a medium close-up at eye level on a
   50 mm lens with shallow depth of field." Put the canvas shape from the brief in this first
   sentence.
2. Subject: who or what, what they are doing, wearing, holding, their expression.
3. Setting and depth: foreground, subject, background.
4. Composition: where things sit in the frame.
5. Light: key, fill, rim, sources, atmosphere.
6. Colour grade: the named palette, shadow and highlight tints, saturation, black level, contrast.
7. Texture and lens: grain, halation, bloom, flare, vignette, sharpness.
8. Mood, in a few words, last.

Length: 150-300 words, under 2500 characters. Every sentence should change the picture; cut the rest
("masterpiece", "8k", "award-winning", "highly detailed" add nothing). Use the same word for the same
thing throughout. For illustrated or 3D images, say the medium and style in concrete terms (cel
shading with thick ink lines, soft gouache, glossy stylised 3D) without naming any studio or artist.

## 4. Reply
In a few lines:
- What you kept (the look in one sentence) and what you changed or invented.
- **Look recipe:** one line with just the light, grade, lens and texture, so the user can paste it
  into other prompts (or into a video prompt with `rix-prompt`) to keep a series consistent.
- The canvas shape to set in Image mode if the brief did not set it, and to generate 2-4 versions.

If the user brings the result back, `inspect_media` both images and name what drifted (grade too
saturated, light from the wrong side, lens too wide), then revise the prompt and call
`set_generation_prompt` again with the complete new prompt.
