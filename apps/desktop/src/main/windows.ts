import { app, screen } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Bounds = { x: number; y: number; width: number; height: number }

const DEFAULT_WIDTH = 1200
const DEFAULT_HEIGHT = 800
const MIN_WIDTH = 1024
const MIN_HEIGHT = 720

function statePath(): string {
  return join(app.getPath('userData'), 'window.json')
}

function readBounds(): Partial<Bounds> {
  try {
    return JSON.parse(readFileSync(statePath(), 'utf8')) as Partial<Bounds>
  } catch {
    return {}
  }
}

export function getWindowBounds(): Bounds {
  const saved = readBounds()
  const width = Math.max(MIN_WIDTH, saved.width ?? DEFAULT_WIDTH)
  const height = Math.max(MIN_HEIGHT, saved.height ?? DEFAULT_HEIGHT)

  const display = screen.getDisplayMatching({
    x: saved.x ?? 0,
    y: saved.y ?? 0,
    width,
    height,
  }).workArea

  // Clamp into the display's usable area so the window never starts off-screen.
  const x = Math.min(
    Math.max(saved.x ?? display.x + (display.width - width) / 2, display.x),
    display.x + display.width - width,
  )
  const y = Math.min(
    Math.max(saved.y ?? display.y + (display.height - height) / 2, display.y),
    display.y + display.height - height,
  )
  return { x, y, width, height }
}

export function saveWindowBounds(bounds: Bounds): void {
  try {
    writeFileSync(statePath(), JSON.stringify(bounds), 'utf8')
  } catch {
    // Persisting geometry is best-effort; never block shutdown on it.
  }
}
