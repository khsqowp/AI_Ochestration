import { describe, expect, it } from 'vitest'
import { locateCandidateOffset } from './JsParserModal'

describe('locateCandidateOffset', () => {
  it('finds an exact candidate in the beautified output', () => {
    const source = 'const api = "/api/users";'
    const beautified = 'const api = "/api/users";\n'

    expect(locateCandidateOffset(beautified, source, '/api/users')).toBe(13)
  })

  it('maps a candidate to its source position when beautification changes its text', () => {
    const source = 'const a=1; /* section; marker */ const b=2;'
    const beautified = 'const a=1;\n/* section;\nmarker */\nconst b=2;\n'

    const offset = locateCandidateOffset(beautified, source, '/* section; marker */')

    expect(offset).toBeGreaterThanOrEqual(0)
    expect(beautified.slice(offset, offset + 2)).toBe('/*')
  })

  it('returns -1 when the candidate exists in neither representation', () => {
    expect(locateCandidateOffset('const a=1;', 'const a=1;', 'not-found')).toBe(-1)
  })
})
