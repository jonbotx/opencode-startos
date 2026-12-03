import {
  providerCa,
  providerCaDirectory,
  providerCaMountpoint,
  providerCaPath,
} from './fileModels/providerCa'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { localProviders } from './localModels'
import { sdk } from './sdk'
import { homeDir, projectsDir, providerKeyEnvVar, uiPort } from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  const adminPassword = await storeJson
    .read((s) => s.adminPassword)
    .const(effects)

  if (!adminPassword) {
    throw new Error('The admin password has not been set')
  }

  // Reactive: a key change rebuilds the daemon and restarts the server so it gains
  // the new `OPENCODE_KEY_*` variable. A provider entry alone needs no restart.
  const providerKeys =
    (await storeJson.read((s) => s.providerKeys).const(effects)) ?? {}
  const providerEnv = Object.fromEntries(
    Object.entries(providerKeys)
      .filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      )
      .map(([id, key]) => [providerKeyEnvVar(id), key]),
  )

  const providers = await localProviders(
    effects,
    (await storeJson.read((s) => s.localBackends).const(effects)) ?? [],
  )

  const systemPackages =
    (await storeJson.read((s) => s.systemPackages).const(effects)) ?? []

  let mounts = sdk.Mounts.of().mountVolume({
    volumeId: 'main',
    subpath: null,
    mountpoint: homeDir,
    readonly: false,
  })
  const pem = await providerCa.read().const(effects)
  const extraCaPath = pem ? providerCaPath : undefined
  if (pem) {
    mounts = mounts.mountVolume({
      volumeId: 'startos',
      subpath: providerCaDirectory,
      mountpoint: providerCaMountpoint,
      readonly: true,
    })
  }

  const subcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'opencode' },
    mounts,
    'opencode-sub',
  )

  return sdk.Daemons.of(effects)
    .addOneshot('projects-dir', {
      subcontainer,
      exec: {
        command: ['mkdir', '-p', projectsDir],
      },
      requires: [],
    })
    .addOneshot('system-packages', {
      subcontainer,
      exec: {
        command: systemPackages.length
          ? [
              'sh',
              '-c',
              'apt-get update && apt-get install -y --no-install-recommends -- "$@"',
              'sh',
              ...systemPackages,
            ]
          : ['true'],
        user: 'root',
      },
      requires: [],
    })
    .addDaemon('opencode', {
      subcontainer,
      exec: {
        command: sdk.useEntrypoint([
          'serve',
          '--hostname',
          '0.0.0.0',
          '--port',
          String(uiPort),
        ]),
        // Where the web app's folder picker opens and new sessions start.
        // `projects-dir` has created it by the time this starts.
        cwd: projectsDir,
        env: {
          OPENCODE_PASSWORD: adminPassword,
          OPENCODE_DISABLE_AUTOUPDATE: '1',
          ...(extraCaPath && { NODE_EXTRA_CA_CERTS: extraCaPath }),
          ...providerEnv,
          ...(Object.keys(providers).length > 0 && {
            OPENCODE_CONFIG_CONTENT: JSON.stringify({ providers }),
          }),
        },
      },
      ready: {
        display: i18n('Web Interface'),
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, uiPort, {
            successMessage: i18n('The web interface is ready'),
            errorMessage: i18n('The web interface is not ready'),
          }),
      },
      requires: ['projects-dir', 'system-packages'],
    })
})
