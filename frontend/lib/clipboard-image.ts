/** The parts of a paste event's clipboard this needs. */
export interface PasteData {
  files: ArrayLike<File>
  getData: (type: string) => string
}

/**
 * The picture a paste should put in an image slot, or null to leave the paste to the
 * text box. Text wins when both are there (Office apps copy text with a picture of it).
 */
export function pastedImageFile(data: PasteData): File | null {
  if (data.getData('text/plain').trim()) return null
  return Array.from(data.files).find((file) => file.type.startsWith('image/')) ?? null
}
