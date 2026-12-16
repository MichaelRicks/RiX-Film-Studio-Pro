---
name: rix-image-prompt
description: Turn a user's idea into one detailed still-image text prompt for RiX Film Studio Pro's Image mode (Z-Image, Krea 2), in a chosen style (photoreal, cinematic, phone photo, 3D animated, anime, illustrated), either as a finished picture or as the first frame of a video, and put it in the prompt box with set_generation_prompt. Use when the user says write an image prompt, image prompt from an idea, make me a picture of, or first frame for my video.
---

# RiX Image Prompt: an idea, as a still-image prompt

The user has an idea in a few words. This skill turns it into one concrete, visual prompt that
Image mode (Z-Image or Krea 2) can draw well: the shot, the subject, the place, the light, the colour
and the texture, all said plainly.

Tool: `set_generation_prompt` to put the finished prompt in the prompt box. Nothing here generates.

**From RiX's "Prompt with Claude" in Image mode** the brief already carries the idea, the style, what
it is for and the canvas shape. Do not ask anything. Write, then call `set_generation_prompt` with the
prompt text only: no `image_path`, `folder` "Image Prompts". If the tool says the Generate screen
isn't open, give the prompt in a code block instead.

## 1. Fill in the idea
Keep everything the user said; their words win. Add only what a picture needs and the idea leaves
open, choosing specific, visual things over general ones:

- **Shot:** distance (close-up to extreme wide), camera height and angle, lens feel (wide and deep,
  normal, long and shallow).
- **Subject:** who or what, apparent age range, build, hair, clothing (cut, colour, material), pose,
  gesture, expression, where they look, what they hold.
- **Setting:** place, era, time of day, weather, surfaces, foreground and background depth.
- **Light:** key direction and quality, source (sun, window, neon, fire, overcast), colour
  temperature, rim light, contrast, atmosphere (haze, dust, rain).
- **Colour:** a palette of 3-5 named colours, saturation, black level.
- **Texture:** grain, bloom, sharpness; for art, the line and paint quality.

Pick one clear moment and one clear subject. One idea per picture: if the user's idea is a story,
show its single most telling instant.

## 2. Style
Write the style in concrete words in the first sentence and keep every later sentence true to it.

- **Photoreal:** a natural photograph, realistic skin with pores and small flaws, real-world light.
- **Cinematic:** a film still: motivated, shaped light with a clear key and soft fill, shallow focus,
  a deliberate colour grade, fine film grain, gentle highlight bloom.
- **Phone photo:** follow the rix-lens skill's "STAGE 2B: Phone-photo still" (but write the prompt
  in this skill's order, not in a code block): an ordinary, unposed phone
  snapshot, plain flat real-world light, deep focus, slight phone-camera noise, nothing staged.
- **3D animated:** a stylised 3D animated-feature render: appealing simplified shapes, soft global
  illumination, subsurface skin, clean materials.
- **Anime:** 2D hand-drawn anime: clean confident line art, flat cel shading with one shadow tone,
  painted backgrounds.
- **Illustrated:** a painting or drawing in a named medium (gouache, oil, ink and wash, watercolour),
  with visible brushwork or line.

Never name an artist, photographer, director, film, show, game, studio, brand, camera brand or film
stock: describe the effect instead. Never name or describe a real person or a known character; write
an original one of a similar general type.

## 3. First frame of a video
When the brief says it is a first frame (it will be animated in Video mode with rix-prompt next):

- One clear subject, fully readable: face visible, hands simple and relaxed or holding one object,
  whole body in frame if the action needs the body.
- A still moment just before the action, never mid-motion: no motion blur, no flying hair or
  splashes frozen in the air.
- Room to move: space in front of the subject in the direction they will look or go.
- A setting with depth (foreground, subject, background) so a camera move has something to reveal.
- No text, signs with words, logos or watermarks.

## 4. Write the prompt
One flowing paragraph (two at most), plain English, in this order:

1. Style, canvas shape and shot: "A photograph, landscape 16:9, a medium shot at eye level with
   shallow depth of field." Put the canvas shape from the brief in this first sentence.
2. Subject: who or what, what they are doing, wearing, holding, their expression.
3. Setting and depth.
4. Composition: where things sit in the frame.
5. Light.
6. Colour.
7. Texture and lens.
8. Mood, in a few words, last.

Length: 120-250 words, under 2000 characters. Every sentence should change the picture; cut filler
("masterpiece", "8k", "award-winning", "highly detailed", "ultra-realistic"). Describe what to show,
not what to avoid: Z-Image and Krea 2 take no negative prompt, and "no X" often adds X. Use the same
word for the same thing throughout.

## 5. Reply
In a few lines:
- What you added to the idea (subject details, place, light) in one sentence.
- **Look recipe:** one line with just the light, colour and texture, so the user can paste it into
  other prompts (or into a video prompt with `rix-prompt`) to keep a series consistent.
- Generate 2-4 versions in Image mode and keep the best.

If the user asks for a change, revise and call `set_generation_prompt` again with the complete new
prompt.
