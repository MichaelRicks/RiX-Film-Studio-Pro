import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { gradeOf, isNeutral, lookName, parseMyLooks, sameGrade } from './my-looks.ts'

const flat = gradeOf({})
const graded = gradeOf({
  filmLook: { presetId: 'noir', intensity: 60 },
  filmTexture: { presetId: '35mm', intensity: 100, grain: 80 },
  colorCorrection: { ...flat.colorCorrection, exposure: 12 },
})

describe('my looks', () => {
  it('knows an untouched clip from a graded one', () => {
    assert.equal(isNeutral(flat), true)
    assert.equal(isNeutral(graded), false)
    assert.equal(isNeutral(gradeOf({ colorCorrection: { ...flat.colorCorrection, tint: 1 } })), false)
  })

  it('compares grades by value, whatever the key order', () => {
    assert.equal(sameGrade(graded, { ...graded, filmLook: { intensity: 60, presetId: 'noir' } }), true)
    assert.equal(sameGrade(graded, { ...graded, filmLook: { presetId: 'noir', intensity: 61 } }), false)
  })

  it('reads back what was stored and skips only the broken entries', () => {
    const look = { id: 'a', name: 'Winter', grade: graded }
    assert.deepEqual(parseMyLooks(JSON.stringify([look, { id: 'b' }, null])), [look])
    assert.deepEqual(parseMyLooks('not json'), [])
    assert.deepEqual(parseMyLooks('{}'), [])
    assert.deepEqual(parseMyLooks(null), [])
  })

  it('names a look when none was typed', () => {
    const look = (name: string) => ({ id: name, name, grade: flat })
    assert.equal(lookName('  Winter ', []), 'Winter')
    assert.equal(lookName('', [look('My look 1'), look('My look 3')]), 'My look 2')
  })
})
