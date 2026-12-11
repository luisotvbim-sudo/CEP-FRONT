import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'
import type { Download } from '@playwright/test'

// Read the actual OOXML package, including numeric cell types and omitted cells.
export async function readWorkbook(download: Download) {
  const bytes = await readFile((await download.path())!)
  const files = new Map<string, string>()
  let end = bytes.length - 22
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('Missing ZIP directory')
  let cursor = bytes.readUInt32LE(end + 16)
  const count = bytes.readUInt16LE(end + 10)
  for (let i = 0; i < count; i++) {
    const compression = bytes.readUInt16LE(cursor + 10)
    const length = bytes.readUInt32LE(cursor + 20)
    const nameLength = bytes.readUInt16LE(cursor + 28)
    const extraLength = bytes.readUInt16LE(cursor + 30)
    const commentLength = bytes.readUInt16LE(cursor + 32)
    const offset = bytes.readUInt32LE(cursor + 42)
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString()
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28)
    const compressed = bytes.subarray(start, start + length)
    files.set(name, (compression === 8 ? inflateRawSync(compressed) : compressed).toString())
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return files
}

export function numericCell(xml: string, cell: string) {
  const match = xml.match(new RegExp(`<c\\b(?=[^>]*\\br="${cell}")([^>]*)>([\\s\\S]*?)</c>`))
  if (!match) return null
  if (/\bt="(?!n")/.test(match[1])) throw new Error(`${cell} is not numeric`)
  const value = match[2].match(/<v>([^<]+)<\/v>/)
  return value ? Number(value[1]) : null
}
