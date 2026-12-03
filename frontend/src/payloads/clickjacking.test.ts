import { describe, expect, it } from 'vitest'
import { buildFrameCheckHtml, normalizeFrameTarget } from './clickjacking'

describe('iframe insertion check', () => {
  it('adds HTTPS to a hostname and preserves an explicit HTTP scheme', () => {
    expect(normalizeFrameTarget('lms-seven-tawny.vercel.app')).toBe('https://lms-seven-tawny.vercel.app/')
    expect(normalizeFrameTarget('http://example.test/path')).toBe('http://example.test/path')
  })

  it('rejects non-web schemes, invalid URLs, and URL-embedded credentials', () => {
    expect(normalizeFrameTarget('javascript:alert(1)')).toBeNull()
    expect(normalizeFrameTarget('data:text/html,hello')).toBeNull()
    expect(normalizeFrameTarget('not a valid host/path')).toBeNull()
    expect(normalizeFrameTarget('https://user:password@example.test')).toBeNull()
  })

  it('generates a visible iframe without a transparent overlay or script', () => {
    const html = buildFrameCheckHtml('https://example.test/account')
    expect(html).toContain('src="https://example.test/account"')
    expect(html).toContain('width:100%;height:600px')
    expect(html).not.toContain('opacity:0.01')
    expect(html).not.toContain('<script')
    expect(buildFrameCheckHtml('javascript:alert(1)')).toBe('')
  })
})
