import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { enhanceBlockedReason } from './enhance-limits.ts'

describe('Enhance detail limits', () => {
  it('doubles a 5 second 768x384 clip, wide or tall', () => {
    assert.equal(enhanceBlockedReason({ width: 768, height: 384, seconds: 5.04 }, 2), null)
    assert.equal(enhanceBlockedReason({ width: 384, height: 768, seconds: 5.04 }, 2), null)
  })

  it('refuses a 6 second clip', () => {
    assert.equal(enhanceBlockedReason({ width: 768, height: 384, seconds: 6.04 }, 2), 'Clips up to 5 seconds only')
  })

  it('refuses to double a clip above 768x384, or one off the 32 grid', () => {
    assert.equal(enhanceBlockedReason({ width: 960, height: 544, seconds: 5 }, 2), 'Clips up to 768x384 only')
    assert.equal(enhanceBlockedReason({ width: 720, height: 400, seconds: 5 }, 2), 'Width and height must divide by 32')
  })

  it('keeps the same-size limits', () => {
    assert.equal(enhanceBlockedReason({ width: 960, height: 512, seconds: 5 }, 1), null)
    assert.equal(enhanceBlockedReason({ width: 1280, height: 704, seconds: 5 }, 1), 'Clips up to 540p only')
  })
})
