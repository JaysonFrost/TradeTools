import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('main app lifecycle', () => {
  it('keeps one TradeTools instance so recorders cannot delete each other cache files', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('app.requestSingleInstanceLock()')
    expect(source).toContain("acquireAppDataInstanceLock(app.getPath('userData'))")
    expect(source).toContain('if (!ownsAppInstance) app.exit(0)')
    expect(source).toContain('if (ownsAppInstance && !keepProxyRunningAfterClose)')
  })

  it('applies recorder metadata only while the recording source revision is unchanged', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('expectedRecordingSourceRevision')
    expect(source).toContain('settingsStore.updateIf(')
    expect(source).toContain('recordingSourceRevision(current.recording) === expectedRecordingSourceRevision')
  })

  it('uses fresh DWM capture bounds for supported terminal windows', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('DwmGetWindowAttribute')
    expect(source).toContain('DWMWA_EXTENDED_FRAME_BOUNDS = 9')
    expect(source).toContain('SetThreadDpiAwarenessContext(new IntPtr(-4))')
    expect(source).toContain('return GetWindowRect(hWnd, out rect)')
    expect(source).toContain('terminalWindowMetadataCacheMs = 5_000')
    expect(source).toContain('terminalWindowMetadataIds.has(windowId)')
  })

  it('stops recording and clip rendering before installing an update', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('beforeInstall: () => stopBackgroundWorkForUpdate()')
    expect(source).toContain('const stopBackgroundWorkForUpdate = async')
    expect(source).toContain('terminalTradeWatcher.stop()')
    expect(source).toContain('cancelClipRender()')
    expect(source).toContain('windowRecorderService.stop()')
    expect(source).toContain('waitForClipRenderIdle()')
  })

  it('uses exact WGC window capture while keeping stale-prone zero-hertz and screen paths disabled', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('windowsDesktopCaptureFallbackFeatures')
    expect(source).not.toContain("'AllowWgcWindowCapturer'")
    expect(source).toContain('AllowWgcWindowZeroHz')
    expect(source).toContain('AllowWgcScreenCapturer')
    expect(source).toContain("app.commandLine.appendSwitch('disable-features'")
  })

  it('loads Windows capture metadata in one non-blocking background process', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const metadataSource = source.slice(
      source.indexOf('type DesktopCaptureSource ='),
      source.indexOf('const toCaptureTargetRef =')
    )

    expect(metadataSource).toContain('windowMetadataEnrichmentPromise')
    expect(metadataSource).toContain('pendingWindowMetadataIds')
    expect(metadataSource).toContain('windowMetadataCacheMs')
    expect(metadataSource.match(/spawn\('powershell\.exe'/g)).toHaveLength(1)
    expect(metadataSource.match(/Add-Type \$source/g)).toHaveLength(1)
    expect(metadataSource).not.toContain("spawnSync('powershell.exe'")
    expect(metadataSource).not.toContain('GetForegroundWindow')
  })

  it('returns and caches base capture sources without awaiting Windows metadata', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const listSource = source.slice(
      source.indexOf('const listWindowCaptureSources ='),
      source.indexOf('const toCaptureTargetRef =')
    )

    expect(listSource).toContain('scheduleWindowMetadataEnrichment(windowIds)')
    expect(listSource).not.toContain('await listWindowMetadata')
    expect(listSource.indexOf('windowCaptureSourcesCache =')).toBeLessThan(listSource.indexOf('scheduleWindowMetadataEnrichment(windowIds)'))
    expect(listSource.indexOf('scheduleWindowMetadataEnrichment(windowIds)')).toBeLessThan(listSource.lastIndexOf('return mappedSources'))
  })

  it('passes video readiness into the automatic terminal trade watcher', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).not.toContain('createObsService')
    expect(source).not.toContain("ipcMain.handle('obs:")
    expect(source).toContain('const ensureVideoRecordingReady')
    expect(source).toContain('createTerminalTradeWatcher')
    expect(source).toContain('ensureVideoRecordingReady,')
    expect(source).toContain('terminalTradeWatcher.start()')
  })

  it('does not wake the renderer recorder when background window recording is stopped', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('let backgroundWindowRecordingEnabled = true')
    expect(source).toContain('let backgroundWindowRecordingStartedAtMs = 0')
    expect(source).toContain('const browserRecordingStartedBySourceId = new Map')
    expect(source).toContain('if (!backgroundWindowRecordingEnabled) return false')
    expect(source).toContain('backgroundWindowRecordingEnabled = true')
    expect(source).toContain('backgroundWindowRecordingEnabled = false')
    expect(source).toContain('backgroundWindowRecordingStartedAtMs = 0')
    expect(source).toContain('browserRecordingStartedBySourceId.clear()')
    expect(source).toContain('notifyWindowRecordingNeeded')
    expect(source).toContain("webContents.send('recording:ensure-window')")
    expect(source).toContain('await windowRecorderService.start(settings)')
    expect(source).toContain('if (status.fallbackRequired) return false')
  })

  it('only reports browser recording ready when the target has the full pre-trade padding', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('const browserRecordingStartedAtMs = (target?: CaptureTargetRef)')
    expect(source).toContain('recordingSourcesMatchingTarget(availableStarts, target)')
    expect(source).toContain("(settings.recording.sourceType === 'window' || settings.recording.saveTradeDisplayOnly) && !recordingTarget")
    expect(source).toContain('const requiredStartMs = event.eventTimeMs - settings.clip.paddingBeforeSeconds * 1000')
    expect(source).toContain('return browserStartedAtMs <= requiredStartMs')
    expect(source).toContain('notifyWindowRecordingNeeded()')
    expect(source).toContain('if (status.fallbackRequired) return false')
    expect(source).toContain('await windowRecorderService.start(settings)')
  })

  it('does not reuse a configured window when terminal source selection is ambiguous', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const resolverSource = source.slice(
      source.indexOf('const resolveTerminalRecordingTarget ='),
      source.indexOf('const terminalTradeWatcher =')
    )

    expect(resolverSource).toContain('Terminal capture window not found; skipping trade until its window is available')
    expect(resolverSource).toContain('return undefined')
    expect(resolverSource).not.toContain('const fallback = configuredCaptureTargets')
    expect(resolverSource).not.toContain('using configured capture target')
  })

  it('keeps duplicate same-named terminal windows selectable without weakening cursor selection', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const selectionSource = await readFile(resolve('src/main/services/recording/terminalWindowSelection.ts'), 'utf8')

    expect(source).toContain('selectTerminalWindowSource(event, terminalSources, electronScreen.getCursorScreenPoint())')
    expect(selectionSource).toContain("if (cursorSource) return { source: cursorSource, candidates, reason: 'cursor' }")
    expect(selectionSource).toContain("if (candidateNames.size === 1) return { source: candidates[0], candidates, reason: 'first' }")
  })

  it('sets the logical recording boundary from an actual browser recorder start signal', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain("ipcMain.handle('recording:browser-started'")
    expect(source).toContain('browserRecordingStartedBySourceId.set(sourceId')
    expect(source).toContain('refreshBackgroundRecordingStartedAtMs()')
    const recordingStartHandler = source.slice(
      source.indexOf("ipcMain.handle('recording:start'"),
      source.indexOf("ipcMain.handle('recording:clear-cache'")
    )
    expect(recordingStartHandler).toContain("started.backend === 'ffmpeg'")
    expect(recordingStartHandler).not.toContain("started.backend === 'browser'")
  })

  it('does not invent a browser recording boundary after clearing the video cache', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const clearCacheHandler = source.slice(
      source.indexOf("ipcMain.handle('recording:clear-cache'"),
      source.indexOf("ipcMain.handle('recording:free-start'")
    )

    expect(clearCacheHandler).toContain('browserRecordingStartedBySourceId.clear()')
    expect(clearCacheHandler).toContain('nativeRecordingStartedAtMs = 0')
    expect(clearCacheHandler).toContain("started.backend === 'ffmpeg'")
    expect(clearCacheHandler).toContain('notifyWindowRecordingNeeded()')
    expect(clearCacheHandler).not.toContain('backgroundWindowRecordingStartedAtMs = Date.now()')
  })

  it('routes macOS system audio through display media loopback into the selected capture source', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const packageJson = await readFile(resolve('package.json'), 'utf8')

    expect(source).toContain('setDisplayMediaRequestHandler')
    expect(source).toContain("audio: settings.recording.systemAudioEnabled ? 'loopback' : undefined")
    expect(source).toContain('source.id === settings.recording.windowSourceId')
    expect(packageJson).toContain('NSAudioCaptureUsageDescription')
  })

  it('always resolves window capture from the live supported-terminal list', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain("settings.recording.sourceType === 'screen'")
    expect(source).toContain("!source.id.startsWith('screen:') && isSupportedTerminalWindowName(source.name)")
    expect(source).not.toContain('hasSavedCaptureSourceReference')
  })

  it('resolves manual buffer and free recording from the live active terminal instead of saved window settings', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const resolverStart = source.indexOf('const resolveManualWindowRecordingTarget =')
    const resolverSource = source.slice(resolverStart, source.indexOf('const selectManualBufferTargets =', resolverStart))
    const manualBufferSource = source.slice(
      source.indexOf('const selectManualBufferTargets ='),
      source.indexOf('let recordingBufferSavePromise')
    )
    const freeStartSource = source.slice(
      source.indexOf("ipcMain.handle('recording:free-start'"),
      source.indexOf("ipcMain.handle('recording:free-pause'")
    )

    expect(resolverStart).toBeGreaterThan(-1)
    expect(resolverSource).toContain('await listWindowCaptureSources(true, true)')
    expect(resolverSource).toContain('isSupportedTerminalWindowName(source.name)')
    expect(resolverSource).toContain('browserRecordingStartedBySourceId.keys()')
    expect(resolverSource).toContain('selectManualTerminalWindowSource')
    expect(resolverSource).toContain('id: settings.recording.windowSourceId')
    expect(resolverSource).toContain('name: settings.recording.windowSourceName')
    expect(resolverSource).not.toContain('configuredCaptureTargets(settings)')
    expect(manualBufferSource).toContain('await resolveManualWindowRecordingTarget(settings)')
    expect(freeStartSource).toContain('await resolveManualWindowRecordingTarget(settings)')
    expect(freeStartSource).toContain('startFreeRecording(settings, captureTarget)')
  })

  it('matches terminal trade events through the strict supported-terminal classifier', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('detectSupportedTerminalWindow(name) === source')
    expect(source).toContain('const sources = await listWindowCaptureSources(true, true)')
    expect(source).toContain('terminalWindowMatchesSource(candidate.name, event.source)')
    expect(source).not.toContain("metascalp: [/metascalp/i, /metatrader/i")
  })

  it('keeps unnamed desktop capture windows selectable instead of dropping them', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('source.name.trim() ||')
    expect(source).not.toContain("filter((source) => source.name.trim().length > 0)")
  })

  it('uses Electron monitor labels for screen capture source names while preserving source ids', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const mapperSource = source.slice(
      source.indexOf('const toWindowCaptureSource ='),
      source.indexOf('const cachedWindowMetadataMaps =')
    )
    const listSource = source.slice(
      source.indexOf('const listWindowCaptureSources ='),
      source.indexOf('const toCaptureTargetRef =')
    )

    expect(mapperSource).toContain("displayLabels.get(displayId)")
    expect(mapperSource).toContain('displayLabel && displayLabel !== sourceName')
    expect(mapperSource).toContain('id: source.id')
    expect(mapperSource).toContain('displayId,')
    expect(listSource).toContain('electronScreen.getAllDisplays()')
    expect(listSource).toContain('String(display.id), display.label.trim()')
    expect(listSource).toContain('toWindowCaptureSource(source, windowProcessIds, windowBounds, displayLabels)')
  })

  it('caches desktop capture source scans because they are expensive in the Electron browser process', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('windowCaptureSourcesCacheMs')
    expect(source).toContain('windowCaptureSourcesCache')
    expect(source).toContain('Date.now() - windowCaptureSourcesCache.loadedAtMs < windowCaptureSourcesCacheMs')
  })

  it('does not keep Binance API polling code in the main process', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).not.toContain('createBinanceFuturesClient')
    expect(source).not.toContain('createBinanceFuturesClipWatcher')
    expect(source).not.toContain('startBinanceFuturesPolling')
    expect(source).not.toContain("ipcMain.handle('binance:")
  })

  it('protects built-in recording segments while a terminal trade is open', async () => {
    const source = await readFile(resolve('src/main/services/trades/terminalTradeRecorder.ts'), 'utf8')

    expect(source).toContain('protectSince()')
    expect(source).toContain('protectActiveTrades')
    expect(source).toContain('earliestEntryTimeMs - settings.clip.paddingBeforeSeconds * 1000')
    expect(source).toContain('getRecordingStartedAtMs')
  })

  it('queues clip rendering jobs without blocking terminal trade event processing', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const watcherSource = await readFile(resolve('src/main/services/trades/terminalTradeRecorder.ts'), 'utf8')

    expect(appSource).toContain('clipRenderQueue')
    expect(appSource).toContain('enqueueClipRender')
    expect(appSource).toContain('runClipRenderQueue')
    expect(appSource).toContain('activeClipRenderJobs')
    expect(appSource).toContain('maxConcurrentClipRenders = 1')
    expect(appSource).toContain('parallelSafe: true')
    expect(appSource).toContain('some((job) => !job.parallelSafe)')
    expect(appSource).toContain('settings: job.settingsSnapshot')
    expect(appSource).toContain('applyWindowRecorderProtection')
    expect(appSource).toContain('watcherProtectedSinceMs')
    expect(appSource).toContain('createClipForClosedTrade: queueClipForClosedTrade')
    expect(appSource).toContain("ipcMain.handle('clips:get-processing-status', () => currentClipProcessingStatus())")
    expect(watcherSource).toContain('поставлен в очередь')
    expect(watcherSource).not.toContain('клип ${closedTrade.symbol} сохранён')
  })

  it('waits for active render processes before releasing the app on normal quit', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(appSource).toContain("app.on('before-quit', (event) =>")
    expect(appSource).toContain('cancelClipRender()')
    expect(appSource).toContain('recordingControlShuttingDown = true')
    expect(appSource).toContain('const pendingBufferSave = recordingBufferSavePromise')
    expect(appSource).toContain('recordingControlQueue.catch(() => undefined).then')
    expect(appSource).toContain('pendingBufferSave?.catch(() => undefined) ?? Promise.resolve()')
    expect(appSource).toContain('waitForClipRenderIdle(30_000)')
    expect(appSource).toContain('gracefulQuitFinished = true')
  })

  it('force-refreshes desktop capture sources for the manual refresh button', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')

    expect(appSource).toContain('listWindowCaptureSources(forceRefresh')
    expect(appSource).toContain("ipcMain.handle('recording:list-window-sources', async (event, forceRefresh")
    expect(preloadSource).toContain("ipcRenderer.invoke('recording:list-window-sources', forceRefresh, terminalWindowsOnly)")
  })

  it('expands built-in multi-monitor trades into target-specific render jobs', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('selectClipRenderTargets')
    expect(source).not.toContain("settings.recording.sourceType === 'screen' && settings.recording.saveTargetMode === 'all'")
    expect(source).toContain('const screenTargets = targets.filter((target) => target.type === \'screen\')')
    expect(source).toContain('return screenTargets')
    expect(source).toContain('captureTarget: target')
    expect(source).toContain('recordingTarget: target')
    expect(source).toContain('queueClipForClosedTrade')
    expect(source).toContain('createClipForClosedTrade: queueClipForClosedTrade')
    expect(source).toContain("if (settings.recording.sourceType === 'screen' && !settings.recording.saveTradeDisplayOnly) return undefined")
    expect(source).not.toContain('captureTargetId')
  })

  it('restricts opt-in screen trade clips to the terminal display or skips them', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain("if (settings.recording.sourceType === 'screen' && !settings.recording.saveTradeDisplayOnly) return undefined")
    expect(source).toContain('screenTargetForTerminalWindow(selection, configuredCaptureTargets(settings), event.processId)')
    expect(source).toContain("if ((settings.recording.sourceType === 'window' || settings.recording.saveTradeDisplayOnly) && !recordingTarget)")
    expect(source).not.toContain('resolveVatagaLayoutMatch')
    expect(source).not.toContain('unavailable-screen:')
  })

  it('hides the dashboard while its recording widget owns the live recorder', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    expect(source).toContain("window.on('close', (event) => {")
    expect(source).toContain('event.preventDefault()\n    window.hide()')
    expect(source).toContain("if (!appQuitRequested && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible() && !mainWindow.isMinimized()) app.quit()")
    expect(source).toContain('appQuitRequested = true')
    expect(source).not.toContain('recordingWidgetWindow.close()')
  })

  it('uses an ephemeral trade window without rewriting the selected recording target', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('resolveTerminalRecordingTarget')
    expect(source).toContain('knownTerminalRecordingTargetIds')
    expect(source).toContain('notifyWindowRecordingNeeded()')
    expect(source).not.toContain('captureTargets: [...targets, target]')
    expect(source).not.toContain('nextCaptureTargets')
    expect(source).not.toContain('captureTargets: nextCaptureTargets')
  })

  it('can cancel queued and active clip render jobs', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')

    expect(source).toContain('abortController: AbortController')
    expect(source).toContain('activeJobId')
    expect(source).toContain('queuedJobs')
    expect(source).toContain('abortController.abort()')
    expect(source).toContain("ipcMain.handle('clips:cancel-render'")
    expect(preloadSource).toContain("ipcRenderer.invoke('clips:cancel-render'")
  })

  it('creates manual buffer clips without routing through the fake BTC test trade', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')

    expect(source).toContain("ipcMain.handle('clips:create-buffer'")
    expect(source).toContain('createManualBufferClip')
    expect(source).not.toContain('createSimulatedClosedTrade(Date.now()')
    expect(preloadSource).toContain("ipcRenderer.invoke('clips:create-buffer'")
  })

  it('records clip render failures and queue activity in the user diagnostics log', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('createAppLogService')
    expect(source).toContain("appLog.info('clip-queue', 'Clip render queued'")
    expect(source).toContain("appLog.error('clip-queue', 'Clip render failed'")
    expect(source).toContain("ipcMain.handle('logs:get'")
    expect(source).toContain("ipcMain.handle('logs:show-file'")
  })

  it('explains long after-exit recording waits in the clip progress status', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('paddingAfterSeconds?: number')
    expect(source).toContain('paddingAfterSeconds: settings.clip.paddingAfterSeconds')
    expect(source).toContain('afterExitWaitSuffix')
    expect(source).toContain('После выхода записываем ещё')
    expect(source).toContain('Секунд после выхода')
  })

  it('reports live clip processing progress instead of leaving the UI parked at 35 percent', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('const currentClipProcessingStatus')
    expect(source).toContain('Math.min(88')
    expect(source).toContain('elapsedSeconds')
    expect(source).toContain('queuedCount')
  })

  it('exposes a system notification test and notifies when a clip enters the queue', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain("ipcMain.handle('notifications:test'")
    expect(source).toContain('const notifyClipCreated')
    expect(source).toContain('void notifyClipCreated(clip).catch')
    expect(source).toContain('Клип сделки готов')
  })

  it('keeps clip rendering queue progress independent from success notifications', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const notifyIndex = source.indexOf('void notifyClipCreated(clip).catch')
    const resolveIndex = source.indexOf('job.resolve?.(clip)')
    const finallyIndex = source.indexOf('} finally {', source.indexOf('const processClipRenderJob'))

    expect(notifyIndex).toBeGreaterThan(-1)
    expect(resolveIndex).toBeGreaterThan(-1)
    expect(finallyIndex).toBeGreaterThan(-1)
    expect(notifyIndex).toBeLessThan(finallyIndex)
    expect(resolveIndex).toBeLessThan(finallyIndex)
    expect(source).not.toContain('await notifyClipCreated(clip)')
  })

  it('uses a Windows notification fallback when native Electron toasts are silent', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('showWindowsBalloonNotification')
    expect(source).toContain('powershell.exe')
    expect(source).toContain('ShowBalloonTip')
  })

  it('registers a Windows AppUserModelID shortcut so toast notifications can appear', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('windowsAppUserModelId')
    expect(source).toContain('ensureWindowsNotificationShortcut')
    expect(source).toContain('shell.writeShortcutLink')
    expect(source).toContain('appUserModelId: windowsAppUserModelId')
    expect(source).toContain("app.getPath('appData')")
  })

  it('keeps dev taskbar pins and shortcuts separate and relaunches the application', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain("app.isPackaged ? 'com.tradetools.desktop' : 'com.tradetools.desktop.dev'")
    expect(source).toContain("app.isPackaged ? 'TradeTools' : 'TradeTools Dev'")
    expect(source).toContain('`${windowsAppName}.lnk`')
    expect(source).toContain("app.on('browser-window-created'")
    expect(source).toContain('window.setAppDetails({')
    expect(source).toContain('relaunchCommand: [process.execPath, ...getWindowsLaunchArgs(false)]')
    expect(source).toContain('relaunchDisplayName: windowsAppName')
    expect(source).toContain('...(process.defaultApp ? [app.getAppPath()] : [])')
    const autostartSource = source.slice(source.indexOf('const applyLaunchAtLogin ='), source.indexOf('const applyAlwaysOnTop ='))
    expect(autostartSource).toContain('if (!app.isPackaged) return')
  })

  it('reports when Windows toast notifications are disabled globally', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('areWindowsToastNotificationsDisabled')
    expect(source).toContain('ToastEnabled')
    expect(source).toContain('Уведомления Windows выключены')
  })

  it('passes explicit Windows login item path and args for autostart', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('path: process.execPath')
    expect(source).toContain('args: getWindowsLaunchArgs()')
    expect(source).toContain("name: 'TradeTools'")
    expect(source).toContain("const windowsProxyRuntimeRunValueName = 'TradeTools Proxy Runtime'")
    expect(source).toContain("const windowsLoginLaunchArg = '--windows-login'")
    expect(source).toContain('windowsProxyRuntimeStartupGraceMs = 8_000')
    expect(source).toContain('process.argv.includes(windowsLoginLaunchArg)')
    expect(source).toContain('conhost.exe --headless')
    expect(source).toContain('run -config')
    expect(source).toContain('applyWindowsProxyRuntimeAutostart(settings)')
    expect(source).toContain('applyLaunchAtLogin(updatedSettings)')
  })

  it('applies the always-on-top system preference only to the main window', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('applyAlwaysOnTop')
    expect(source).toContain('mainWindow?.setAlwaysOnTop(settings.system.alwaysOnTop)')
    expect(source).toContain('applyAlwaysOnTop(updatedSettings)')
    expect(source).toContain('applyAlwaysOnTop(settings)')
  })

  it('creates a compact always-pinned recording widget with recording and buffer hotkeys', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')
    const controlSource = await readFile(resolve('src/shared/recordingControl.ts'), 'utf8')

    expect(source).toContain('let mainWindow: BrowserWindow | undefined')
    expect(source).toContain('let recordingWidgetWindow: BrowserWindow | undefined')
    expect(source).toContain('const createRecordingWidgetWindow')
    expect(source).toContain("getRecordingWidgetPlacement(electronScreen.getPrimaryDisplay(), process.platform === 'win32')")
    expect(source).toContain('alwaysOnTop: true')
    expect(source).toContain('skipTaskbar: true')
    expect(source).toContain('frame: false')
    const widgetSource = source.slice(source.indexOf('const createRecordingWidgetWindow'), source.indexOf('const repositionRecordingWidgetWindow'))
    expect(widgetSource).toContain('show: true')
    expect(widgetSource).not.toContain('show: false')
    expect(widgetSource).not.toContain("window.once('ready-to-show'")
    expect(source).toContain("window: 'recording-widget'")
    expect(source).toContain("ipcMain.handle('app:show-recording-widget'")
    expect(source).not.toContain('app:toggle-recording-widget-always-on-top')
    expect(source).not.toContain('recordingWidgetWindow.setAlwaysOnTop(!recordingWidgetWindow.isAlwaysOnTop())')
    expect(source).toContain('recordingWidgetWindow.showInactive()')
    expect(source).not.toContain('recordingWidgetWindow.show()')
    expect(source).not.toContain('recordingWidgetWindow.setAlwaysOnTop(true)\n  recordingWidgetWindow.showInactive()')
    expect(source).toContain("electronScreen.on('display-metrics-changed'")
    expect(source).toContain("electronScreen.on('display-removed'")
    expect(source).toContain("webContents.send('settings:changed', updatedSettings)")
    expect(source).toContain("globalShortcut.register(recordingToggleAccelerator")
    expect(source).toContain('globalShortcut.register(recordingBufferSaveAccelerator')
    expect(source).toContain('if (recordingBufferSavePromise) return recordingBufferSavePromise')
    expect(source).toContain('const savePromise = recordingControlQueue.then(async () => {')
    expect(source).toContain("if (recordingControlShuttingDown || !recordingControlStatus.enabled) throw new Error('Фоновая запись остановлена')")
    const bufferSaveSource = source.slice(source.indexOf('const saveLatestRecordingBuffer'), source.indexOf('let recordingToggleHotkeyBusy'))
    expect(bufferSaveSource.indexOf("if (recordingControlShuttingDown) throw new Error('Приложение завершает работу')"))
      .toBeGreaterThan(bufferSaveSource.indexOf('await settingsStore.load()'))
    const manualBufferSource = source.slice(source.indexOf('const enqueueManualBufferRender'), source.indexOf('const cancelClipRender'))
    expect(manualBufferSource.indexOf("if (recordingControlShuttingDown) throw new Error('Приложение завершает работу')"))
      .toBeGreaterThan(manualBufferSource.indexOf('await settingsStore.load()'))
    expect(source).toContain('const results = await Promise.allSettled(')
    expect(source).toContain("result.status === 'rejected'")
    expect(source).toContain("if (recordingBufferSavePromise) return 'Сохраняется буфер'")
    expect(source).toContain('if (recordingToggleHotkeyBusy) return')
    expect(source).toContain('saveLatestRecordingBuffer()')
    expect(controlSource).toContain("recordingBufferSaveAccelerator = 'CommandOrControl+Shift+F10'")
    expect(controlSource).toContain('bufferHotkey: string')
    expect(controlSource).toContain('bufferHotkeyAvailable: boolean')
    expect(source).toContain('recordingControlStatus.bufferHotkeyAvailable = bufferHotkeyRegistered')
    expect(preloadSource).not.toContain('getRecordingWidgetAlwaysOnTop')
    expect(preloadSource).not.toContain('toggleRecordingWidgetAlwaysOnTop')
    expect(source).toContain('globalShortcut.unregisterAll()')
  })

  it('keeps an inactive Windows widget above the taskbar and stops recovery when closed', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const widgetSource = source.slice(source.indexOf('const createRecordingWidgetWindow'), source.indexOf('const repositionRecordingWidgetWindow'))

    expect(source).toContain('const keepRecordingWidgetOnTop')
    expect(source).toContain('!recordingWidgetWindow.isVisible()')
    expect(source).toContain("recordingWidgetWindow.setAlwaysOnTop(true, 'pop-up-menu')")
    expect(source).toContain('recordingWidgetWindow.moveTop()')
    expect(widgetSource).toContain("window.on('show', keepRecordingWidgetOnTop)")
    expect(widgetSource).toContain("window.on('moved', keepRecordingWidgetOnTop)")
    expect(widgetSource).toContain("window.on('blur', keepRecordingWidgetOnTop)")
    expect(widgetSource.includes("process.platform === 'win32' ? setInterval(keepRecordingWidgetOnTop, 100) : undefined")).toBe(true)
    const closeSource = widgetSource.slice(widgetSource.indexOf("window.on('closed'"))
    expect(closeSource.includes('if (keepOnTopTimer) clearInterval(keepOnTopTimer)')).toBe(true)
    const keepOnTopSource = source.slice(source.indexOf('const keepRecordingWidgetOnTop'), source.indexOf("app.on('second-instance'"))
    expect(keepOnTopSource).not.toContain('.focus(')
    expect(keepOnTopSource).not.toContain('.show(')
    expect((source.match(/keepRecordingWidgetOnTop\(\)/g) ?? []).length).toBeGreaterThanOrEqual(3)
    const showSource = source.slice(source.indexOf('const showRecordingWidget'), source.indexOf('app.whenReady'))
    expect(showSource).toContain('repositionRecordingWidgetWindow()')
    expect(source).toContain("ipcMain.handle('app:close-recording-widget', () => recordingWidgetWindow?.close())")
  })

  it('owns recording intent in main and separates it from engine cleanup', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')
    const recorderSource = await readFile(resolve('src/main/services/recording/windowRecorderService.ts'), 'utf8')

    expect(source).toContain("ipcMain.handle('recording:get-control-status'")
    expect(source).toContain("ipcMain.handle('recording:set-enabled'")
    expect(source).toContain("ipcMain.handle('recording:report-status'")
    expect(source).toContain("ipcMain.handle('recording:stop-engine'")
    expect(source).toContain('windowRecorderService.noteBrowserRecordingStarted(startedRecording)')
    expect(source).toContain('windowRecorderService.noteBrowserRecordingStopped({ sourceId, captureEpochId })')
    expect(source).toContain('windowRecorderService.resetBrowserRecordingSources()')
    expect(source).toContain("ipcMain.handle('recording:check'")
    expect(source).toContain("event.sender !== mainWindow?.webContents")
    expect(source).toContain('notifyWindowRecordingNeeded()')
    expect(source).toContain('const checkStartedAtMs = Date.now()')
    expect(source).toContain('recorderStatusHasFreshSegments(status, settings, checkStartedAtMs)')
    expect(recorderSource).toContain('source.lastSegmentAtMs >= notBeforeMs')
    expect(source).toContain('gateRevision !== recordingGateRevision || !backgroundWindowRecordingEnabled || recordingControlShuttingDown')
    expect(source).toContain("ipcMain.handle('recording:clear-cache', async (event)")
    expect(source).toContain("ipcMain.handle('recording:free-start', async (event)")
    expect(source).toContain("ipcMain.handle('recording:free-finish', async (event)")
    expect(source).not.toContain("ipcMain.handle('recording:stop'")
    expect(source).toContain("webContents.send('recording:control-status'")
    expect(source).toContain('activeTradeCount > 0')
    expect(source).toContain('freeRecording.active')
    expect(source).toContain('freeRecording.exporting')
    expect(source).not.toContain("settings.recording.mode !== 'window'")
    expect(source).toContain('getRecordingGateRevision: () => recordingGateRevision')
    expect(source).toContain('gateRevision !== recordingGateRevision')
    expect(source).toContain('await windowRecorderService.stop()')
    expect(source).toContain('const previousEnabled = recordingControlStatus.enabled')
    expect(source).toContain('backgroundWindowRecordingEnabled = previousEnabled')
    expect(preloadSource).toContain('getControlStatus')
    expect(preloadSource).toContain('setEnabled')
    expect(preloadSource).toContain('reportStatus')
    expect(preloadSource).not.toContain("stop: (): Promise<void> => ipcRenderer.invoke('recording:stop')")
    expect(preloadSource).toContain('stopEngine')
    expect(preloadSource).toContain('onControlStatus')
    expect(preloadSource).toContain("ipcRenderer.on('settings:changed', listener)")
    expect(source).toContain("backgroundRecordingEnabled: recordingControlStatus.enabled")
  })

  it('can leave the local proxy running after app close without spawning duplicates next launch', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const xraySource = await readFile(resolve('src/main/services/proxies/xrayLocalRuntime.ts'), 'utf8')

    expect(appSource).toContain('keepProxyRunningAfterClose')
    expect(appSource).toContain('applyProxyQuitPreference')
    expect(appSource).toContain('if (ownsAppInstance && !keepProxyRunningAfterClose) void stopLocalXrayRuntime()')
    expect(xraySource).toContain('isReusableLocalXrayOwner')
    expect(xraySource).toContain('storedLocalXrayConfigMatches')
    expect(xraySource).toContain('Локальный proxy уже запущен')
    expect(xraySource).toContain('isManagedLocalXrayOwner(owner, configPath)')
    expect(xraySource).toContain('await stopLocalXrayRuntime(input.localPort, input.appDataDir)')
  })

  it('opens TradeTools and starts terminal watching without waiting for proxy recovery', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('const proxyAutostartRetryDelaysMs = [0, 5_000, 15_000]')
    expect(source).toContain('for (const delayMs of proxyAutostartRetryDelaysMs)')
    expect(source).toContain("appLog.error('proxy-autostart', 'Автозапуск proxy не удался, будет повтор'")
    expect(source).toContain('void startStoredProxyRuntimeWithRetries(settings, undefined, initialProxyDelayMs)')
    expect(source).toContain("appLog.info('proxy-autostart', 'Сохранённый proxy запущен'")
    const autostartSource = source.slice(source.indexOf('const startStoredProxyRuntime ='), source.indexOf('const focusMainWindow ='))
    expect(autostartSource).not.toContain('clearProxyRuntimeConfig')
    const startAppSource = source.slice(source.indexOf('const startApp ='), source.indexOf('void startApp()'))
    const proxyStartIndex = startAppSource.indexOf('void startStoredProxyRuntimeWithRetries(settings, undefined, initialProxyDelayMs)')
    expect(startAppSource.indexOf('createMainWindow()')).toBeLessThan(proxyStartIndex)
    expect(startAppSource.indexOf('terminalTradeWatcher.start()')).toBeLessThan(proxyStartIndex)
    expect(startAppSource.indexOf('createMainWindow()')).toBeLessThan(startAppSource.indexOf('secretStore.getTmmApiKey()'))
    expect(startAppSource).not.toContain('proxyReadyPromise')
    expect(startAppSource).not.toContain('await Promise.race([')
    expect(source).toContain('localProxyType: runtime.localProxyType')
  })

  it('recovers the saved proxy if another Windows app kills Xray after startup', async () => {
    const source = await readFile(resolve('src/main/app.ts'), 'utf8')

    expect(source).toContain('const proxyRuntimeWatchdogIntervalMs = 5_000')
    expect(source).toContain('setInterval(() => void recoverStoredProxyRuntime(), proxyRuntimeWatchdogIntervalMs)')
    expect(source).toContain("appLog.warn('proxy-watchdog', 'Локальный proxy пропал, перезапускаем'")
    expect(source).toContain("appLog.info('proxy-watchdog', 'Локальный proxy восстановлен'")
    expect(source).toContain('.finally(startProxyRuntimeWatchdog)')
    expect(source).toContain('proxyRuntimeWatchdogEnabled = false')
    expect(source).toContain('stopProxyRuntimeWatchdog()')
  })

  it('exposes a proxy disconnect action that stops Xray and disables background running', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')
    const panelSource = await readFile(resolve('src/renderer/components/settings/ProxyVaultPanel.tsx'), 'utf8')

    expect(appSource).toContain("'proxies:disconnect'")
    expect(appSource).toContain("await stopLocalXrayRuntime(settings.proxyRuntime.localPort, app.getPath('userData'))")
    expect(appSource).toContain('keepProxyRunningAfterClose: false')
    expect(preloadSource).toContain("disconnect: (): Promise<AppSettings> => ipcRenderer.invoke('proxies:disconnect')")
    expect(panelSource).toContain('proxies.disconnect()')
  })

  it('uses the main-process local Xray status for disconnect visibility', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')
    const panelSource = await readFile(resolve('src/renderer/components/settings/ProxyVaultPanel.tsx'), 'utf8')
    const xraySource = await readFile(resolve('src/main/services/proxies/xrayLocalRuntime.ts'), 'utf8')

    expect(appSource).toContain("'proxies:get-local-runtime-status'")
    expect(preloadSource).toContain("getLocalRuntimeStatus: (): Promise<boolean> => ipcRenderer.invoke('proxies:get-local-runtime-status')")
    expect(panelSource).toContain('getLocalRuntimeStatus()')
    expect(panelSource).toContain('{localProxyRunning && (')
    expect(panelSource).toContain('const refreshInterval = setInterval(refresh, 5_000)')
    expect(panelSource).toContain('clearInterval(refreshInterval)')
    expect(panelSource).toContain('localProxyStatusRefresh.current')
    expect(panelSource).toContain('refreshLocalProxyRuntimeStatus')
    expect(xraySource).toContain('isLocalXrayRuntimeRunning')
    expect(xraySource).toContain('Локальный Xray не остановился')
  })

  it('starts VPN bypass monitoring with the local proxy and exposes its status through preload', async () => {
    const appSource = await readFile(resolve('src/main/app.ts'), 'utf8')
    const preloadSource = await readFile(resolve('src/preload/index.ts'), 'utf8')
    const panelSource = await readFile(resolve('src/renderer/components/settings/ProxyVaultPanel.tsx'), 'utf8')

    expect(appSource).toContain('vpnBypassMonitor.start()')
    expect(appSource).toContain('vpnBypassMonitor.stop()')
    expect(appSource).toContain('rebindLocalProxy: rebindStoredProxyRuntime')
    expect(appSource).toContain('proxyRuntimeRebinding')
    expect(appSource).toContain("powerMonitor.on('resume', refreshVpnBypassOnSystemEvent)")
    expect(appSource).toContain("powerMonitor.on('unlock-screen', refreshVpnBypassOnSystemEvent)")
    expect(appSource).toContain("'proxies:connect-chain'")
    expect(appSource).toContain("'proxies:refresh-vpn-bypass'")
    expect(panelSource).toContain("localProxyRunning || vpnBypassStatus?.state === 'needs-uac' || vpnBypassStatus?.state === 'attention'")
    expect(preloadSource).toContain('connectChain')
    expect(preloadSource).toContain('getVpnBypassStatus')
    expect(preloadSource).toContain('onVpnBypassStatus')
  })
})
