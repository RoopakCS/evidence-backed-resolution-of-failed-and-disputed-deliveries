import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DeliveryInstructions } from './delivery-instructions'

describe('customer instruction media', () => {
  it('renders all media alongside the original text without autoplay', () => {
    const html = renderToStaticMarkup(<DeliveryInstructions instructions={[{
      id: 'instruction', instructionType: 'DeliveryLocation', status: 'Pending', instructionText: 'Leave at reception.\nAsk for Meena.',
      photoUrl: 'https://media.example/door.jpg', audioUrl: 'https://media.example/note.webm', videoUrl: 'https://media.example/entrance.mp4',
    }]} />)
    expect(html).toContain('Leave at reception.\nAsk for Meena.')
    expect(html).toContain('<img')
    expect(html).toContain('<audio')
    expect(html).toContain('<video')
    expect(html.match(/controls=""/g)).toHaveLength(2)
    expect(html.match(/preload="none"/g)).toHaveLength(2)
    expect(html).not.toContain('autoPlay')
    expect(html).not.toContain('autoplay')
    expect(html).toContain('Open instruction 1 photo at full size')
  })

  it('keeps media-only instructions visible and rejects unsafe URLs', () => {
    const html = renderToStaticMarkup(<DeliveryInstructions instructions={[{
      id: 'media-only', instructionType: 'Other', status: 'Pending', instructionText: '',
      photoUrl: 'javascript:alert(1)', audioUrl: 'file:///private/note.mp3', videoUrl: 'https://media.example/video',
    }]} />)
    expect(html).toContain('Photo unavailable')
    expect(html).toContain('Voice instruction unavailable')
    expect(html).toContain('<video')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('file:')
  })

  it('preserves text-only assignments and the empty state', () => {
    const html = renderToStaticMarkup(<DeliveryInstructions instructions={[{
      id: 'legacy', instructionType: 'SpecialHandling', status: 'Pending', instructionText: 'Keep upright',
    }]} />)
    expect(html).toContain('Keep upright')
    expect(html).not.toContain('<audio')
    expect(renderToStaticMarkup(<DeliveryInstructions instructions={[]} />)).toContain('No special instructions')
  })
})
