const { app, BrowserWindow, session } = require('electron');
const path = require('node:path');
const branding = require('../branding.json');
const fullName = `${branding.title} ${branding.subtitle}`;
app.setName(fullName);

function createWindow() {
  const window = new BrowserWindow({
    title: fullName,
    width: 1320,
    height: 900,
    minWidth: 800,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  if (app.isPackaged) {
    window.loadFile(path.join(__dirname, '../dist/index.html'));
  } else {
    window.loadURL('http://127.0.0.1:5173');
  }
}

app.whenReady().then(() => {
  session.defaultSession.on('will-download', (_event, item) => {
    const extension = path.extname(item.getFilename()).slice(1);
    item.setSaveDialogOptions({
      title: 'Сохранить результат расчёта',
      defaultPath: path.join(app.getPath('documents'), path.basename(item.getFilename())),
      filters: [{ name: extension === 'docx' ? 'Документ Word' : 'Файл результата', extensions: [extension || '*'] }],
    });
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  if (app.isPackaged) {
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: /^(https?|wss?|ftp):/i.test(details.url) });
    });
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
