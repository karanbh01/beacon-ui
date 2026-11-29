import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { OpenChevron } from '../../views/index-overview/Implementation'
import '../MenuButton/MenuButton.css'
import './HeaderChoice.css'

export interface Choice<T extends string> {
  value: T
  label: string
}

/** Clear of the name it hangs from. */
const DROP = 4

/**
 * A column's or a section's name that switches what it shows, from a short
 * list under it (Karan, 2026-11-28), with the chevron a row opens on. The
 * list is drawn over the page rather than in the head, whose cells clip, as
 * the table's own column menu is.
 */
export function HeaderChoice<T extends string>({
  choices,
  value,
  onChange,
  label
}: {
  choices: readonly Choice<T>[]
  value: T
  onChange: (next: T) => void
  label: string
}): ReactElement {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ top: number; left: number } | undefined>(undefined)
  const shown = choices.find((choice) => choice.value === value)?.label ?? value

  useLayoutEffect(() => {
    const at = anchor.current
    if (!open || at === null) return
    const rect = at.getBoundingClientRect()
    setPlace({ top: rect.bottom + DROP, left: rect.left })
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (list.current?.contains(target) === true || anchor.current?.contains(target) === true)
        return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="header-choice"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
        }}
      >
        {shown}
        <OpenChevron open={open} />
      </button>
      {open &&
        createPortal(
          <div
            ref={list}
            className="dropdown-surface menu-button-list header-choice-list"
            role="menu"
            aria-label={label}
            style={place ?? { visibility: 'hidden' }}
          >
            {choices.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="menuitem"
                className="menu-button-item type-11"
                onClick={() => {
                  setOpen(false)
                  onChange(choice.value)
                }}
              >
                <span className="menu-button-tick" aria-hidden="true">
                  {choice.value === value ? '✓' : ''}
                </span>
                {choice.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  )
}
