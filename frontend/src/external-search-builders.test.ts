import { describe, expect, it } from 'vitest'
import { EXTERNAL_SEARCH_PROVIDERS, findExternalSearchProvider } from './external-search-builders'

const build = (id: string, values: Record<string, string>) => {
  const provider = findExternalSearchProvider(id)
  if (!provider) throw new Error(`Unknown provider: ${id}`)
  return provider.build(values)
}

describe('external search query builders', () => {
  it('registers a builder for every requested service', () => {
    expect(EXTERNAL_SEARCH_PROVIDERS.map(provider => provider.id)).toEqual([
      'google-dorks', 'shodan', 'publicwww', 'onyphe', 'fullhunt', 'vulners', 'crtsh', 'censys',
    ])
  })

  it('builds Google operators from plain values and normalizes a pasted URL to its host', () => {
    expect(build('google-dorks', {
      domain: 'https://example.com/login?next=1', keywords: 'admin', exact: 'backup file', fileType: '.pdf', inUrl: 'export', inTitle: 'index', exclude: 'public',
    })).toBe('site:example.com admin "backup file" filetype:pdf inurl:export intitle:index -public')
  })

  it('assembles Shodan filters without emitting empty conditions', () => {
    expect(build('shodan', { hostname: 'example.com', port: '443', product: 'nginx' })).toBe('hostname:example.com port:443 product:"nginx"')
  })

  it('uses the source snippet directly for PublicWWW without inventing unsupported filter syntax', () => {
    expect(build('publicwww', { snippet: 'jquery.min.js' })).toBe('jquery.min.js')
  })

  it('builds ONYPHE OQL, Vulners Lucene, and Censys CenQL queries', () => {
    expect(build('onyphe', { domain: 'example.com', protocol: 'ssh', product: 'OpenSSH' })).toBe('domain:example.com protocol:ssh product:"OpenSSH"')
    expect(build('vulners', { product: 'Apache HTTP Server', cve: 'cve-2024-12345' })).toBe('"Apache HTTP Server" AND CVE-2024-12345')
    expect(build('censys', { domain: 'example.com', port: '443', product: 'nginx' })).toBe('host.dns.names = "example.com" AND host.services.port = 443 AND host.services.software.product = "nginx"')
  })

  it('creates a FullHunt API template without embedding a credential and a crt.sh pattern', () => {
    expect(build('fullhunt', { domain: 'https://example.com/a' })).toBe('GET https://fullhunt.io/api/v1/domain/example.com/details\nX-API-KEY: <로컬에서_직접_설정>')
    expect(build('crtsh', { domain: 'example.com', wildcard: 'true' })).toBe('%.example.com')
  })

  it('returns an empty query until required user input exists', () => {
    for (const provider of EXTERNAL_SEARCH_PROVIDERS) expect(provider.build({})).toBe('')
  })
})
