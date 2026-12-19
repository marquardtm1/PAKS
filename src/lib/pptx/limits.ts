/** Grenzen des PowerPoint-Imports (#44). Die ganze Datei liegt beim Lesen im Speicher. */
export const PPTX_WARN_BYTES = 200 * 1024 * 1024
export const PPTX_MAX_BYTES = 1024 * 1024 * 1024
/** Hinweis bei eingebetteten Videos ab dieser Größe (wie im Fall-Formular, #12). */
export const VIDEO_WARN_BYTES = 50 * 1024 * 1024
/** Dateiendungen, die der Import annimmt (.pptm: Makros werden nie ausgeführt). */
export const PPTX_EXTENSIONS = ['.pptx', '.ppsx', '.pptm'] as const
/** Alte PowerPoint-Formate: nur Hinweis „als .pptx speichern“. */
export const LEGACY_EXTENSIONS = ['.ppt', '.pps', '.pot'] as const

const lower = (name: string) => name.toLowerCase()
export const isPresentationName = (name: string) => PPTX_EXTENSIONS.some((e) => lower(name).endsWith(e))
export const isLegacyPresentationName = (name: string) => LEGACY_EXTENSIONS.some((e) => lower(name).endsWith(e))
