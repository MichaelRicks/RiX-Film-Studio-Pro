import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { pastedImageFile } from './clipboard-image.ts'

const image = new File(['a'], 'image.png', { type: 'image/png' })
const paste = (files: File[], text = '') => ({ files, getData: () => text })

describe('pastedImageFile', () => {
  it('takes a copied picture', () => {
    assert.equal(pastedImageFile(paste([image])), image)
  })

  it('leaves text pastes alone, even with a picture attached', () => {
    assert.equal(pastedImageFile(paste([], 'a prompt')), null)
    assert.equal(pastedImageFile(paste([image], 'a prompt')), null)
  })

  it('ignores copied files that are not pictures', () => {
    const notes = new File(['b'], 'notes.txt', { type: 'text/plain' })
    assert.equal(pastedImageFile(paste([notes])), null)
  })
})
