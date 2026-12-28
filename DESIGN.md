# TradeTools Design System — Obsidian Graphite

## Mode

**Operate** — a desktop trading utility kept open alongside Vataga, TigerTrade, LootX, MetaScalp, and Colibri during long trading sessions. Scanability, calm visual hierarchy, predictable native-feeling controls, and accurate live state lead. No decorative grids, glassmorphism, neon cyan/purple palettes, hard offset shadows, left-stripe accent bars, eyebrows/kickers, or nested card clutter.

## Palette

Neutral dark obsidian graphite with silver-white text hierarchy, restrained warm amber primary action, and semantic status signals used strictly on state indicators. Single unified dark theme across the entire app and floating recording widget.

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#0c0d0f` | Primary workspace canvas |
| `--rail` | `#101215` | Left navigation rail and wizard sidebar |
| `--surface` | `#141619` | Primary work panels and cards |
| `--surface-elevated` | `#1c1f24` | Inputs, hover states, active nav pill, secondary buttons |
| `--surface-recessed` | `#090a0c` | Telemetry strips, log viewer, address/code wells, clip preview well |
| `--border` | `#23262c` | Default hairline divider and panel border |
| `--border-strong` | `#323741` | Emphasized border, active nav/control border, floating surfaces |
| `--text` | `#f2f4f7` | Primary foreground text |
| `--text-secondary` | `#adb3bd` | Secondary copy, subtitles, descriptions |
| `--text-muted` | `#8b919c` | Muted labels, timestamps, placeholders (>= 4.5:1 on `--surface-elevated`) |
| `--action` | `#e5a038` | Primary action fill, focus ring, caret, active emphasis |
| `--action-hover` | `#f0ae4a` | Primary action hover fill |
| `--action-foreground` | `#111214` | High-contrast text on primary action buttons |
| `--success` | `#22c55e` | Live recording dot, active progress bar |
| `--success-surface` | `rgba(34, 197, 94, 0.1)` | Success status tint |
| `--success-border` | `rgba(34, 197, 94, 0.28)` | Success border |
| `--success-text` | `#86efac` | Success foreground text |
| `--warning` | `#f0a53a` | Warning indicator |
| `--warning-surface` | `rgba(240, 165, 58, 0.1)` | Warning status tint |
| `--warning-border` | `rgba(240, 165, 58, 0.3)` | Warning border |
| `--warning-text` | `#fbd08d` | Warning foreground text |
| `--danger` | `#ef5350` | Error dot / destructive accent |
| `--danger-surface` | `rgba(239, 83, 80, 0.1)` | Error / destructive tint |
| `--danger-border` | `rgba(239, 83, 80, 0.3)` | Error / destructive border |
| `--danger-text` | `#fca5a5` | Error / destructive text |
| `--info` | `#94a3b8` | Neutral technical info signal |
| `--info-surface` | `rgba(148, 163, 184, 0.1)` | Info status tint |
| `--info-border` | `rgba(148, 163, 184, 0.24)` | Info border |
| `--info-text` | `#cbd5e1` | Info foreground text |

## Typography

Self-hosted under CSP `font-src 'self'`:

- **UI sans:** `@fontsource-variable/golos-text` (`"Golos Text Variable", "Golos Text", "Segoe UI", system-ui, sans-serif`) — Cyrillic-native UI typography for headings, navigation, labels, controls, and body copy.
- **Technical monospace:** `@fontsource/jetbrains-mono` (`"JetBrains Mono", "Cascadia Mono", Consolas, monospace`) with `font-variant-numeric: tabular-nums` — used strictly for data and telemetry: IPs, ports, filenames, durations, crypto addresses, versions, logs, and numeric counters.

Scale:

- Page title (`h1`): `26px` (`1.625rem`), semibold (`600`), tracking `-0.025em`, `text-wrap: balance`.
- Section title (`h2`): `16px–18px`, semibold (`600`), tracking `-0.015em`.
- Card / row title (`h3`): `14px`, semibold (`600`).
- Body / inputs / buttons: `14px` (`13px` for compact row actions), line-height `1.5`.
- Field labels / captions: `12px`, medium (`500`), sentence case.
- Badges / micro UI text floor: `11px` minimum (no text below `11px`).

## Geometry & Depth

- `--radius-panel: 12px` for primary cards, banners, and sections.
- `--radius-control: 8px` for buttons, inputs, selects, rows, and segmented controls.
- `--radius-badge: 6px` for compact status badges.
- `--shadow-floating: 0 24px 64px rgba(0, 0, 0, 0.6)` reserved strictly for floating overlays (SetupWizard modal and RecordingWidget window).
- Workspace surfaces use flat hairline borders (`1px solid var(--border)`), with zero decorative shadows, zero side-stripe borders, and no nested card-in-card boxes.

## Signature Move: Live Tally & Signal Strip

Operational control decks (`Автозапись терминалов` and `ProxyVaultPanel` connection header) embed a recessed `--surface-recessed` strip with live state pills, `tabular-nums` telemetry (source, replay buffer fill, active position count), and hop-by-hop route breadcrumbs (`entry -> exit`) paired with local endpoint binding (`SOCKS5 127.0.0.1:1083`).

## Layout Rhythm & Information Architecture

- Full-bleed desktop two-pane shell: committed left rail (`--rail`, `252px` on `lg+`) and scrollable main workspace (`--bg`, inner container max-width `1240px`).
- **Видео page**: Unified top Recording Command Deck (`Автозапись терминалов` + compact recessed `Свободная запись` strip) followed by underline workspace tabs (`Клипы` with live count, `Настройки`, `Логи`). Clip cards render as compact 1-line horizontal rows with 2 text buttons (`Смотреть`, `TMM`) and 5 tooltip icon actions.
- **Прокси page**: Persistent top Connection Bar (live status dot, server count, route breadcrumb, 1-click copyable terminal endpoint, protocol select, primary connect/disconnect controls, single collapsible `Состояние и проверки`) followed by underline workspace tabs (`Серверы и связка` with sticky right-side server form, `Настройки и напоминания`).
- **Сказать спасибо page**: Compact intro/warning strip + aligned 3-column QR wallet grid (`TRC20`, `TON`, `BSC`).
- Vertical section spacing: `20px` (`space-y-5`) between major workspace regions; `12px–16px` inside grouped controls.
- More space above headings than below; hairline horizontal dividers inside multi-section panels (`RecordingSettingsPanel`) instead of nested boxes.
- Single `<UpdateBanner>` slot above `<Dashboard>` content.
