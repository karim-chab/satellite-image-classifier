// Turns class ids like "dense_residential" or "SeaLake" into "Dense residential" / "Sea lake".
export function prettyLabel(id: string): string {
  const words = id
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// A stable, distinct colour per class, spread around the colour wheel.
export function classColor(index: number, total: number): string {
  const hue = Math.round((index * 360) / Math.max(total, 1) + (index % 2) * 17) % 360
  return `hsl(${hue} 55% 42%)`
}

export type Sample = { file: string; label: string }
