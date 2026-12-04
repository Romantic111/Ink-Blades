const { app, BrowserWindow, dialog, shell } = require('electron');
const site = new URL(require('./site.json').url);
if (site.protocol !== 'https:') throw new Error('Ink & Blades requires an HTTPS site URL.');

function openSiteWindow() {
  const window = new BrowserWindow({
    title: 'Ink & Blades',
    width: 1280,
    height: 850,
    minWidth: 360,
    minHeight: 480,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  const contents = window.webContents;
  function openExternal(url) {
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      void shell.openExternal(url.href).catch(console.error);
    }
  }
  contents.on('will-navigate', (event, address) => {
    const url = new URL(address);
    if (url.origin !== site.origin) {
      event.preventDefault();
      openExternal(url);
    }
  });
  contents.on('will-redirect', (event, address) => {
    if (new URL(address).origin !== site.origin) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url: address }) => {
    const url = new URL(address);
    if (url.origin === site.origin) void window.loadURL(url.href).catch(console.error);
    else openExternal(url);
    return { action: 'deny' };
  });
  contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  contents.session.setPermissionCheckHandler(() => false);

  void window.loadURL(site.href).catch(error => {
    if (error.code === 'ERR_ABORTED' || window.isDestroyed()) return;
    dialog.showErrorBox('Ink & Blades 无法打开', `访问 ${site.href} 失败。\n${error.message}`);
    app.quit();
  });
}

app.whenReady().then(openSiteWindow);
app.on('window-all-closed', () => app.quit());
