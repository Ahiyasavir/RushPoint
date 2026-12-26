// Rotate a captured photo before it is sent (change: jaffa-race-fixes). With the phone's rotation
// lock on, a picture taken sideways is saved sideways and nothing in the file says so, so only the
// person looking at it can tell. They tap, it turns.

/** Clockwise quarter turns, 0 to 3. */
export function nextTurns(turns: number): number {
  return (turns + 1) % 4;
}

export function rotatedSize(width: number, height: number, turns: number): { width: number; height: number } {
  return turns % 2 === 1 ? { width: height, height: width } : { width, height };
}

/**
 * A new JPEG turned `turns` quarters clockwise. Always call it with the ORIGINAL capture and the
 * total turns, so four taps never re-encode the photo four times. Throws when the browser cannot.
 */
export async function rotatePhoto(photo: File, turns: number): Promise<File> {
  if (turns % 4 === 0) return photo;
  const bitmap = await createImageBitmap(photo);
  try {
    const size = rotatedSize(bitmap.width, bitmap.height, turns);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no canvas context');
    g.translate(size.width / 2, size.height / 2);
    g.rotate((turns * Math.PI) / 2);
    g.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
    if (!blob) throw new Error('encode failed');
    return new File([blob], photo.name, { type: 'image/jpeg' });
  } finally {
    bitmap.close?.();
  }
}
