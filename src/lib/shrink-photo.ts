// A phone photo made small enough for a field connection: the longest side at most 900 px, as JPEG. Drawing it anew
// also drops everything the camera wrote into the file, such as the location.
const MAX_SIDE = 900

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    const done = (then: () => void) => () => {
      URL.revokeObjectURL(url)
      then()
    }
    img.onload = done(() => resolve(img))
    img.onerror = done(() => reject(new Error('This photo could not be read. Please take it again.')))
    img.src = url
  })

export const shrinkPhoto = async (file: File): Promise<Blob> => {
  const img = await loadImage(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  if (!blob) throw new Error('This photo could not be read. Please take it again.')
  return blob
}
