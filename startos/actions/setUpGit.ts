import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { homeDir, runUser } from '../utils'

const { InputSpec, Value } = sdk

const sshDir = `${homeDir}/.ssh`
const sshKey = `${sshDir}/id_ed25519`

const homeMount = sdk.Mounts.of().mountVolume({
  volumeId: 'main',
  subpath: null,
  mountpoint: homeDir,
  readonly: false,
})

export const setUpGit = sdk.Action.withInput(
  // id
  'set-up-git',

  // metadata
  {
    name: i18n('Set Up Git'),
    description: i18n(
      'Set the name and email on OpenCode’s commits, and get the SSH key to add to GitHub, Forgejo, or another git host so OpenCode can push.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  },

  // input spec
  InputSpec.of({
    name: Value.text({
      name: i18n('Name'),
      description: i18n('The author name on commits OpenCode makes.'),
      required: true,
      default: null,
    }),
    email: Value.text({
      name: i18n('Email'),
      description: i18n('The author email on commits OpenCode makes.'),
      required: true,
      default: null,
      inputmode: 'email',
    }),
  }),

  // prefill
  async ({ effects }) =>
    sdk.SubContainer.withTemp(
      effects,
      { imageId: 'opencode' },
      homeMount,
      'read-git-config',
      async (sub) => {
        const get = async (key: string) =>
          String(
            (
              await sub.exec(['git', 'config', '--global', '--get', key], {
                user: runUser,
              })
            ).stdout,
          ).trim() || undefined
        return { name: await get('user.name'), email: await get('user.email') }
      },
    ),

  // execution
  async ({ effects, input }) => {
    const publicKey = await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'opencode' },
      homeMount,
      'set-up-git',
      async (sub) => {
        await sub.execFail(
          ['git', 'config', '--global', 'user.name', input.name],
          { user: runUser },
        )
        await sub.execFail(
          ['git', 'config', '--global', 'user.email', input.email],
          { user: runUser },
        )
        // ssh-keygen does not create the directory it writes the key into.
        await sub.execFail(['mkdir', '-p', '-m', '700', sshDir], {
          user: runUser,
        })
        await sub.execFail(
          [
            'sh',
            '-c',
            'test -f "$1" || ssh-keygen -q -t ed25519 -N "" -C "$2" -f "$1"',
            'sh',
            sshKey,
            input.email,
          ],
          { user: runUser },
        )
        return String(
          (await sub.execFail(['cat', `${sshKey}.pub`], { user: runUser }))
            .stdout,
        ).trim()
      },
    )

    return {
      version: '1',
      title: i18n('Git Is Set Up'),
      message: i18n(
        'Add this public key to your account on your git host — on GitHub, Settings → SSH and GPG keys — then clone with the SSH address (git@…).',
      ),
      result: {
        type: 'single',
        value: publicKey,
        masked: false,
        copyable: true,
        qr: false,
        launchable: false,
      },
    }
  },
)
