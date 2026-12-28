import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('visual system', () => {
  it('defines the unified Obsidian Graphite palette and self-hosted fonts', async () => {
    const [tokens, globals, entry, html, button, card, badge] = await Promise.all([
      readFile(resolve('src/renderer/styles/tokens.css'), 'utf8'),
      readFile(resolve('src/renderer/styles/globals.css'), 'utf8'),
      readFile(resolve('src/renderer/main.tsx'), 'utf8'),
      readFile(resolve('src/renderer/index.html'), 'utf8'),
      readFile(resolve('src/renderer/components/ui/Button.tsx'), 'utf8'),
      readFile(resolve('src/renderer/components/ui/Card.tsx'), 'utf8'),
      readFile(resolve('src/renderer/components/ui/Badge.tsx'), 'utf8')
    ])

    expect(tokens).toContain('--bg: #0c0d0f')
    expect(tokens).toContain('--rail: #101215')
    expect(tokens).toContain('--action: #e5a038')
    expect(tokens).toContain('--success: #22c55e')
    expect(tokens).toContain('--radius-panel: 12px')
    expect(tokens).not.toContain('data-interface-theme')
    expect(tokens).not.toContain('--grid-line')
    expect(globals).toContain('Golos Text')
    expect(globals).not.toContain('linear-gradient')
    expect(globals).not.toContain('data-interface-theme')
    expect(globals).not.toContain('blueprint-frame')
    expect(globals).not.toContain('Inter')
    expect(entry).toContain('@fontsource-variable/golos-text')
    expect(entry).toContain('@fontsource/jetbrains-mono/400.css')
    expect(entry).not.toContain('interfaceTheme')
    expect(html).toContain("font-src 'self'")
    expect(button).toContain('--radius-control')
    expect(card).toContain('--radius-panel')
    expect(badge).toContain('--radius-badge')
  })

  it('keeps one unified theme across the shell, sidebar, settings and widget', async () => {
    const [shell, sidebar, widget, globals, settings] = await Promise.all([
      readFile(resolve('src/renderer/components/layout/AppShell.tsx'), 'utf8'),
      readFile(resolve('src/renderer/components/layout/Sidebar.tsx'), 'utf8'),
      readFile(resolve('src/renderer/components/recording/RecordingWidget.tsx'), 'utf8'),
      readFile(resolve('src/renderer/styles/globals.css'), 'utf8'),
      readFile(resolve('src/main/services/settings/settings.ts'), 'utf8')
    ])

    expect(shell).not.toContain("from 'framer-motion'")
    expect(shell).not.toContain('interfaceTheme')
    expect(shell).not.toContain('blueprint-frame')
    expect(sidebar).not.toContain('Оформление')
    expect(sidebar).not.toContain('Классика')
    expect(sidebar).not.toContain('Чертёж')
    expect(sidebar).not.toContain('interfaceTheme')
    expect(settings).not.toContain('interfaceTheme')
    const widgetSurface = globals.match(/html\[data-window='recording-widget'\] #root > main \{([^}]+)\}/)?.[1]
    expect(widgetSurface).toContain('var(--surface)')
    expect(widgetSurface).toContain('var(--border-strong)')
    expect(widget).not.toContain('applyInterfaceTheme')
  })

  it('uses a seamless dark Windows titlebar without the default menu bar', async () => {
    const [app, shell, globals] = await Promise.all([
      readFile(resolve('src/main/app.ts'), 'utf8'),
      readFile(resolve('src/renderer/components/layout/AppShell.tsx'), 'utf8'),
      readFile(resolve('src/renderer/styles/globals.css'), 'utf8')
    ])

    expect(app).toContain("backgroundColor: '#0c0d0f'")
    expect(app).toContain("autoHideMenuBar: process.platform === 'win32'")
    expect(app).toContain("process.platform === 'win32' ? 'hidden' : 'default'")
    expect(app).toContain("titleBarOverlay: { color: '#0c0d0f', symbolColor: '#adb3bd', height: 34 }")
    expect(app).toContain("if (process.platform === 'win32') window.removeMenu()")
    expect(shell).toContain('window-drag-bar')
    expect(globals).toContain('-webkit-app-region: drag')
  })
})
