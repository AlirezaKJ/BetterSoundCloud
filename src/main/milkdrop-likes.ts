import { join } from 'node:path'
import { app } from 'electron'
import { readLikes, toggleLike } from '@shared/visualizer'
import { readRecord, writeJson } from './json-file'

/**
 * The MilkDrop presets the listener liked (CLAUDE.md §22, "Liked presets"): their names, kept in
 * `<userData>/milkdrop-likes.json`, so "Liked only" plays them across launches. A name, not an
 * index: the pack's order is not stable between versions, its names are.
 */

let likes: string[] | null = null
const listeners = new Set<(likes: string[]) => void>()

function file(): string {
  return join(app.getPath('userData'), 'milkdrop-likes.json')
}

export function getLikes(): string[] {
  likes ??= readLikes(readRecord(file())['likes'])
  return likes
}

/** Like the preset, or unlike it if it was liked. Answers whether it is liked now. */
export function toggleLikedPreset(name: string): boolean {
  likes = toggleLike(getLikes(), name)
  try {
    writeJson(file(), { likes })
  } catch (error) {
    console.error('[visualizer] could not keep the liked presets:', error)
  }
  for (const listener of listeners) listener(likes)
  return likes.includes(name)
}

export function onLikesChange(listener: (likes: string[]) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
