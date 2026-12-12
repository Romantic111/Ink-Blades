import { isDesktop } from './runtime';

const commands = () => import('@tauri-apps/api/core').then(module => module.invoke);
let desktopMode: Promise<'primary' | 'secondary' | 'unsupported'> | undefined;
let activeAccount: string | null = null;
let channel: BroadcastChannel | undefined;

export class DuplicateDesktopLogin extends Error {
  constructor(readonly account: string) {
    super('这个账号已经在另一个 Ink & Blades 窗口登录。');
  }
}

function accountChannel(): BroadcastChannel {
  if (!channel) {
    channel = new BroadcastChannel('ink-blades-desktop-account');
    channel.onmessage = event => {
      if (activeAccount && event.data === activeAccount) {
        void import('./desktop').then(module => module.focusMainWindow());
      }
    };
  }
  return channel;
}

export function getDesktopSessionMode() {
  if (!isDesktop()) return Promise.resolve('unsupported' as const);
  return desktopMode ??= commands()
    .then(invoke => invoke<boolean>('desktop_is_secondary'))
    .then(secondary => secondary ? 'secondary' as const : 'primary' as const)
    .catch(() => 'unsupported' as const);
}

export async function claimDesktopAccount(server: string, qq: string): Promise<void> {
  if (await getDesktopSessionMode() === 'unsupported') return;
  const account = JSON.stringify([new URL(server).origin, qq]);
  const invoke = await commands();
  if (!await invoke<boolean>('desktop_claim_account', { account })) throw new DuplicateDesktopLogin(account);
}

export async function checkDesktopAccount(server: string, qq: string): Promise<void> {
  if (await getDesktopSessionMode() === 'unsupported') return;
  const account = JSON.stringify([new URL(server).origin, qq]);
  const invoke = await commands();
  if (!await invoke<boolean>('desktop_account_available', { account })) throw new DuplicateDesktopLogin(account);
}

export function markDesktopAccountActive(server: string, qq: string): void {
  if (!isDesktop() || typeof BroadcastChannel === 'undefined') return;
  activeAccount = JSON.stringify([new URL(server).origin, qq]);
  accountChannel();
}

export function focusExistingDesktopAccount(account: string): void {
  if (typeof BroadcastChannel !== 'undefined') accountChannel().postMessage(account);
}

export async function releaseDesktopAccount(): Promise<void> {
  activeAccount = null;
  if (await getDesktopSessionMode() !== 'unsupported') {
    const invoke = await commands();
    await invoke('desktop_release_account');
  }
}

export async function getDesktopSessionValue(key: string): Promise<string | null> {
  const invoke = await commands();
  return invoke('desktop_session_value', { key });
}

export async function setDesktopSessionValue(key: string, value: string | null): Promise<void> {
  const invoke = await commands();
  await invoke('desktop_set_session_value', { key, value });
}
