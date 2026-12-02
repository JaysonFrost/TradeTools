import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import * as xrayLocalRuntime from '../../src/main/services/proxies/xrayLocalRuntime'

type LocalXrayOwnerPredicate = (owner: {
  pid: number
  name?: string
  path?: string
  commandLine?: string
}, configPath: string) => boolean

const isManagedLocalXrayOwner = (xrayLocalRuntime as unknown as {
  isManagedLocalXrayOwner: LocalXrayOwnerPredicate
}).isManagedLocalXrayOwner

describe('isManagedLocalXrayOwner', () => {
  it('requires the TradeTools config path in an Xray listener command line', () => {
    const configPath = 'C:\\Users\\Igor\\AppData\\Roaming\\TradeTools\\xray-runtime\\config.json'
    const xrayPath = 'C:\\Users\\Igor\\AppData\\Roaming\\TradeTools\\xray-runtime\\xray.exe'

    expect(isManagedLocalXrayOwner({
      pid: 1234,
      name: 'xray.exe',
      path: xrayPath,
      commandLine: `"${xrayPath}" run -config "C:\\Users\\Igor\\other-xray-config.json"`
    }, configPath)).toBe(false)
    expect(isManagedLocalXrayOwner({
      pid: 1235,
      name: 'xray.exe',
      path: xrayPath,
      commandLine: `"${xrayPath}" run -config "${configPath}"`
    }, configPath)).toBe(true)
    expect(isManagedLocalXrayOwner({
      pid: 1236,
      name: 'xray.exe',
      path: xrayPath,
      commandLine: `"${xrayPath}" run -config "c:\\users\\igor\\appdata\\roaming\\tradetools\\xray-runtime\\config.json"`
    }, configPath)).toBe(true)
  })
})

describe('createLocalXrayConfig', () => {
  it('binds VLESS outbound to the selected physical interface when provided', () => {
    const boundConfig = xrayLocalRuntime.createLocalXrayConfig({
      localPort: 1083,
      entryHost: '92.38.129.126',
      entryPort: 443,
      entryUuid: '11111111-1111-4111-8111-111111111111',
      outboundInterface: 'Ethernet'
    }) as {
      outbounds: Array<{ streamSettings: { network: string, sockopt?: { interface: string } } }>
    }

    expect(boundConfig.outbounds[0]?.streamSettings).toEqual({
      network: 'tcp',
      sockopt: {
        interface: 'Ethernet'
      }
    })

    const unboundConfig = xrayLocalRuntime.createLocalXrayConfig({
      localPort: 1083,
      entryHost: '92.38.129.126',
      entryPort: 443,
      entryUuid: '11111111-1111-4111-8111-111111111111'
    }) as {
      outbounds: Array<{ streamSettings: { network: string, sockopt?: { interface: string } } }>
    }

    expect(unboundConfig.outbounds[0]?.streamSettings).toEqual({
      network: 'tcp'
    })
  })
})

describe('getXrayCoreCandidates', () => {
  it('uses only an explicit TradeTools override or a TradeTools-owned Xray core', () => {
    const appDataDir = 'C:\\Users\\Igor\\AppData\\Roaming\\tradetools'
    expect(xrayLocalRuntime.getXrayCoreCandidates(
      appDataDir,
      'D:\\tools\\tradetools-xray.exe'
    )).toEqual([
      'D:\\tools\\tradetools-xray.exe',
      join(appDataDir, 'xray-core', process.platform === 'win32' ? 'xray.exe' : 'xray'),
      join(appDataDir, 'xray', process.platform === 'win32' ? 'xray.exe' : 'xray')
    ])
  })
})
