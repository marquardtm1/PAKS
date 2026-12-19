import { describe, expect, it, vi } from 'vitest'
import { notify, subscribeNotifications } from './notifications'

describe('Meldungs-Kanal', () => {
  it('puffert vor der Anzeige und reicht nach; danach direkt; nach Abmelden wieder Puffer', () => {
    notify('früh', 'error')
    const seen = vi.fn()
    const off = subscribeNotifications(seen)
    expect(seen).toHaveBeenCalledWith({ text: 'früh', kind: 'error', action: undefined })
    notify('jetzt')
    expect(seen).toHaveBeenLastCalledWith({ text: 'jetzt', kind: 'info', action: undefined })
    off()
    notify('später', 'success')
    expect(seen).toHaveBeenCalledTimes(2)
    const again = vi.fn()
    subscribeNotifications(again)()
    expect(again).toHaveBeenCalledWith({ text: 'später', kind: 'success', action: undefined })
  })
})
