// Finds Claude transcripts on disk and reads them as they grow. Read-only: this file opens
// files with flag 'r' and never writes, renames or deletes anything.
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { feed, newTranscript, type TranscriptState } from './transcript'

const join = (...parts: string[]): string => parts.join('/').replace(/\/{2,}/g, '/')

const isDir = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * Every `projects` folder a Claude transcript can live in: ~/.claude/projects, each
 * ~/.claude/<name>/projects, and `<dir>/projects` for each CLAUDE_CONFIG_DIR seen.
 */
export function configRoots(home: string, configDirs: Iterable<string>): string[] {
  const roots: string[] = []
  const claude = join(home, '.claude')
  if (isDir(join(claude, 'projects'))) roots.push(join(claude, 'projects'))
  let names: string[] = []
  try {
    names = readdirSync(claude).sort()
  } catch {
    // no ~/.claude here
  }
  for (const name of names) {
    if (name !== 'projects' && isDir(join(claude, name, 'projects'))) roots.push(join(claude, name, 'projects'))
  }
  for (const dir of configDirs) {
    const root = join(dir.replace(/\/+$/, ''), 'projects')
    if (!roots.includes(root)) roots.push(root)
  }
  return roots
}

/** The `<session id>.jsonl` file in any project folder of any root, or null while there is none. */
export function findTranscript(sessionId: string, roots: readonly string[]): string | null {
  if (!/^[\w.-]+$/.test(sessionId) || sessionId.startsWith('.')) return null
  for (const root of roots) {
    let projects: string[]
    try {
      projects = readdirSync(root)
    } catch {
      continue
    }
    for (const project of projects) {
      const path = join(root, project, `${sessionId}.jsonl`)
      if (existsSync(path)) return path
    }
  }
  return null
}

export class TranscriptError extends Error {
  constructor(
    readonly kind: 'read' | 'parse',
    message: string
  ) {
    super(message)
  }
}

const CHUNK = 1 << 20
const NEWLINE = 10
// Rows that only carry a copy of the API request: large, and nothing in them is shown.
const SKIPPED = '{"type":"api-request'

/** Reads a transcript from where it stopped last time and folds the new rows into one state. */
export class TranscriptReader {
  state: TranscriptState = newTranscript()
  private offset = 0
  private carry = new Uint8Array(0)
  private broken = false
  private decoder = new TextDecoder()

  constructor(readonly path: string) {}

  /** Reads what was appended and returns the state. Throws a TranscriptError. */
  poll(): TranscriptState {
    let size: number
    try {
      size = statSync(this.path).size
    } catch (error) {
      this.broken = true
      throw new TranscriptError('read', `Can't read the transcript: ${(error as Error).message}`)
    }
    if (this.broken || size < this.offset) this.reset()
    if (size === this.offset) return this.state
    let fd = -1
    try {
      fd = openSync(this.path, 'r')
      while (this.offset < size) {
        const buffer = new Uint8Array(Math.min(CHUNK, size - this.offset))
        const n = readSync(fd, buffer, 0, buffer.length, this.offset)
        if (n <= 0) break
        this.offset += n
        this.take(buffer.subarray(0, n))
      }
    } catch (error) {
      this.broken = true
      if (error instanceof TranscriptError) throw error
      throw new TranscriptError('read', `Can't read the transcript: ${(error as Error).message}`)
    } finally {
      if (fd >= 0) closeSync(fd)
    }
    return this.state
  }

  private reset(): void {
    this.state = newTranscript()
    this.offset = 0
    this.carry = new Uint8Array(0)
    this.broken = false
  }

  /** Splits complete rows off the bytes read so far; a half-written last row waits. */
  private take(bytes: Uint8Array): void {
    const all = new Uint8Array(this.carry.length + bytes.length)
    all.set(this.carry)
    all.set(bytes, this.carry.length)
    let start = 0
    for (let i = 0; i < all.length; i++) {
      if (all[i] !== NEWLINE) continue
      this.row(this.decoder.decode(all.subarray(start, i)))
      start = i + 1
    }
    this.carry = all.slice(start)
  }

  private row(line: string): void {
    if (!line.trim() || line.startsWith(SKIPPED)) return
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      this.broken = true
      throw new TranscriptError('parse', "Can't parse the transcript: a row is not valid JSON")
    }
    if (parsed && typeof parsed === 'object') feed(this.state, parsed as Record<string, unknown>)
  }
}
