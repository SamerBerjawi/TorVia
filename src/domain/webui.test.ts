import { describe, expect, it } from 'vitest'
import { publicFolder, switchPrompt, webUIFolderProblem, webUISwitch, webUITarget } from './webui'

const prefs = (enabled: boolean, path: string) => ({ alternative_webui_enabled: enabled, alternative_webui_path: path, dht: true })

describe('web UI switching', () => {
  it('reads the Web UI the preferences serve', () => {
    expect(webUITarget(prefs(true, ' /torvia '))).toEqual({ kind: 'folder', path: '/torvia' })
    expect(webUITarget(prefs(false, '/torvia'))).toEqual({ kind: 'builtin' })
    expect(webUITarget({ dht: true })).toBeNull()
  })

  it('detects a switch only when the served Web UI changes', () => {
    const torvia = prefs(true, '/torvia')
    expect(webUISwitch(torvia, torvia)).toBeNull()
    expect(webUISwitch(torvia, { ...torvia, dht: false })).toBeNull()
    expect(webUISwitch(torvia, prefs(true, '/torvia/'))).toBeNull() // same folder
    expect(webUISwitch(torvia, prefs(true, '/vuetorrent'))).toEqual({ kind: 'folder', path: '/vuetorrent' })
    expect(webUISwitch(torvia, prefs(false, '/torvia'))).toEqual({ kind: 'builtin' })
    expect(webUISwitch(prefs(false, '/torvia'), prefs(true, '/torvia'))).toEqual({ kind: 'folder', path: '/torvia' })
    // The folder is only remembered while the built-in UI stays on: nothing switches.
    expect(webUISwitch(prefs(false, '/torvia'), prefs(false, '/vuetorrent'))).toBeNull()
    expect(webUISwitch({ dht: true }, { dht: false })).toBeNull()
  })

  it('checks the public folder, on Linux and Windows paths', () => {
    expect(publicFolder('/config/vuetorrent')).toBe('/config/vuetorrent/public')
    expect(publicFolder(' /config/vuetorrent/ ')).toBe('/config/vuetorrent/public')
    expect(publicFolder('C:\\qBittorrent\\torvia\\')).toBe('C:\\qBittorrent\\torvia/public')
  })

  it('accepts a folder only when it holds public/index.html', () => {
    expect(webUIFolderProblem(['/vt/public/index.html', '/vt/public/favicon.ico'])).toBeNull()
    expect(webUIFolderProblem(['C:/vt/public/index.html'])).toBeNull()
    expect(webUIFolderProblem(['/vt/public/index.html.bak'])).toMatch(/public\/index\.html” is missing/)
    expect(webUIFolderProblem([])).toMatch(/is missing/)
    expect(webUIFolderProblem(404)).toMatch(/doesn’t exist/)
    expect(webUIFolderProblem(400)).toMatch(/full path/)
  })

  it('tells the way back to Torvia before switching', () => {
    const home = { kind: 'folder', path: '/torvia' } as const
    expect(switchPrompt({ kind: 'builtin' }, home).body).toContain('“Files location” to /torvia')
    expect(switchPrompt({ kind: 'folder', path: '/vt' }, home).body).toMatch(/found a Web UI in \/vt.*to \/torvia\.$/)
    expect(switchPrompt({ kind: 'builtin' }, { kind: 'builtin' }).body).not.toContain('come back')
    expect(switchPrompt({ kind: 'builtin' }, null).body).not.toContain('come back')
  })
})
