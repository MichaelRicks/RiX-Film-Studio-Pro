import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  FILM_TEXTURES,
  ffmpegTextureGrain,
  ffmpegTextureOptics,
  resolveFilmTexture,
  rolloffCurve,
} from '../../shared/film-texture.ts'

const opts = { prefix: 't', width: 1920, height: 1080 }

describe('film texture', () => {
  it('ships its presets with unique ids, gentlest first', () => {
    assert.deepEqual(FILM_TEXTURES.map((t) => t.id), ['subtle', '35mm', '16mm', 'super-8mm'])
    const grain = FILM_TEXTURES.map((t) => t.values.grain)
    assert.deepEqual(grain, [...grain].sort((a, b) => a - b))
  })

  it('does nothing when unset, at zero strength or unknown', () => {
    for (const clip of [undefined, { presetId: '35mm', intensity: 0 }, { presetId: 'nope', intensity: 100 }]) {
      assert.equal(resolveFilmTexture(clip), null)
      assert.equal(ffmpegTextureOptics(clip, opts), '')
      assert.equal(ffmpegTextureGrain(clip, { ...opts, seed: 1 }), '')
    }
  })

  it('trims one part without touching the others', () => {
    const full = resolveFilmTexture({ presetId: '35mm', intensity: 100 })!
    const noGrain = resolveFilmTexture({ presetId: '35mm', intensity: 100, grain: 0 })!
    assert.equal(noGrain.grain, 0)
    assert.equal(noGrain.softness, full.softness)
    assert.equal(ffmpegTextureGrain({ presetId: '35mm', intensity: 100, grain: 0 }, { ...opts, seed: 1 }), '')
  })

  it('keeps the roll-off monotonic and leaves mid grey alone', () => {
    for (const texture of FILM_TEXTURES) {
      const table = rolloffCurve(resolveFilmTexture({ presetId: texture.id, intensity: 100 })!)
      for (let i = 1; i < table.length; i++) assert.ok(table[i] >= table[i - 1], `${texture.id} dips at ${i}`)
      assert.ok(Math.abs(table[16] - 0.5) < 0.001)
    }
  })

  it('leaves no pad dangling when halation is off', () => {
    const chain = ffmpegTextureOptics({ presetId: '35mm', intensity: 100, halation: 0 }, opts)
    assert.ok(!chain.includes('['))
  })
})
