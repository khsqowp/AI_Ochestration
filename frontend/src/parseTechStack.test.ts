import { describe, expect, it } from 'vitest'
import { parseTechStackText } from './parseTechStack'

describe('parseTechStackText', () => {
  it('parses simple "name version" lines unchanged', () => {
    expect(parseTechStackText('nginx 1.18.0\napache tomcat 9.0.1\njquery 3.3.1')).toEqual([
      { product: 'nginx', version: '1.18.0' },
      { product: 'apache tomcat', version: '9.0.1' },
      { product: 'jquery', version: '3.3.1' },
    ])
  })

  it('parses a real Wappalyzer copy/paste dump into product/version pairs', () => {
    const pasted = `[분석](https://www.wappalyzer.com/technologies/analytics/?utm_source=popup)

Google Analytics
GA4
[JavaScript 프레임워크](https://www.wappalyzer.com/technologies/javascript-frameworks/?utm_source=popup)

GSAP
3.11.1
[기타](https://www.wappalyzer.com/technologies/miscellaneous/?utm_source=popup)

[Open Graph](https://www.wappalyzer.com/technologies/miscellaneous/open-graph/?utm_source=popup)

LottieFiles
5.6.5
[JavaScript 그래픽](https://www.wappalyzer.com/technologies/javascript-graphics/?utm_source=popup)

Chart.js
50% 확실
[태그 관리자](https://www.wappalyzer.com/technologies/tag-managers/?utm_source=popup)

[Google Tag Manager](https://www.wappalyzer.com/technologies/tag-managers/google-tag-manager/?utm_source=popup)
[JavaScript 라이브러리](https://www.wappalyzer.com/technologies/javascript-libraries/?utm_source=popup)

[Swiper](https://www.wappalyzer.com/technologies/javascript-libraries/swiper/?utm_source=popup)

Moment.js
2.29.4

Lodash
4.17.15

jQuery
1.6.4`
    expect(parseTechStackText(pasted)).toEqual([
      { product: 'Google Analytics', version: 'GA4' },
      { product: 'GSAP', version: '3.11.1' },
      { product: 'Open Graph', version: '' },
      { product: 'LottieFiles', version: '5.6.5' },
      { product: 'Chart.js', version: '' },
      { product: 'Google Tag Manager', version: '' },
      { product: 'Swiper', version: '' },
      { product: 'Moment.js', version: '2.29.4' },
      { product: 'Lodash', version: '4.17.15' },
      { product: 'jQuery', version: '1.6.4' },
    ])
  })

  it('ignores blank lines and unknown markdown links pass through as plain names', () => {
    expect(parseTechStackText('\n\n[Some Tool](https://example.com)\n1.2.3\n\n')).toEqual([
      { product: 'Some Tool', version: '1.2.3' },
    ])
  })
})
