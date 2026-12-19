/** Bild in die Bühne einpassen: Seitenverhältnis bleibt, kleine Bilder werden größer, große kleiner. */
export function fitSize(natural: { w: number; h: number }, stage: { w: number; h: number }) {
  const s = Math.min(stage.w / natural.w, stage.h / natural.h)
  // Gerundet, aber nie größer als die Bühne (Gleitkomma: 400 × 2,55 = 1019,999…).
  return { w: Math.min(stage.w, Math.round(natural.w * s)), h: Math.min(stage.h, Math.round(natural.h * s)) }
}
