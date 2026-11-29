/** A box's axes, each in three, in the order they are drawn. */
export const AXES = {
  size: ['large', 'mid', 'small'],
  style: ['value', 'blend', 'growth'],
  theme: ['core', 'mixed', 'thematic']
} as const

type Axis = keyof typeof AXES

/**
 * Which box is shown: Morningstar's style box, the theme box, size down and
 * how thematic a name is across (Karan, 2026-11-28), or style down and theme
 * across (Karan, 2026-11-29). Each has its own three tables from the engine,
 * named for it, with a column named for each axis.
 */
export type BoxKind = 'style' | 'theme' | 'style_theme'

export const BOXES: Record<BoxKind, { down: Axis; across: Axis; name: string; title: string }> = {
  style: { down: 'size', across: 'style', name: 'Style', title: 'Style box' },
  theme: { down: 'size', across: 'theme', name: 'Theme', title: 'Theme box' },
  style_theme: {
    down: 'style',
    across: 'theme',
    name: 'Style × theme',
    title: 'Style by theme box'
  }
}
