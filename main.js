const { app, BrowserWindow, shell, dialog, ipcMain } = require('electron');
const fs = require('fs');
const { execFile } = require('child_process');
const path = require('path');

// ---------------------------------------------------------------------------
// AGGIORNAMENTI AUTOMATICI (electron-updater, provider GitHub)
// Repository: Waltervizzi/ore-ivao-e-vatsim (Release GitHub).
// Ogni Release deve contenere: installer NSIS (.exe), latest.yml e
// il file .blockmap dell'installer. Owner/repo sono in update-config.json.
// Se il repository o la Release non esistono ancora, o l'app non è stata
// installata tramite installer NSIS, il controllo fallisce in silenzio
// e l'avvio non viene mai bloccato.
// ---------------------------------------------------------------------------
function loadUpdateConfig() {
  const fallback = { owner: 'Waltervizzi', repo: 'ore-ivao-e-vatsim' };
  const candidates = [
    path.join(path.dirname(app.getPath('exe')), 'update-config.json'),
    path.join(__dirname, 'update-config.json'),
  ];
  for (const p of candidates) {
    try {
      const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (cfg && cfg.owner && cfg.repo) return cfg;
    } catch (e) { /* prova il prossimo */ }
  }
  return fallback;
}

function setupAutoUpdate(win) {
  const { owner, repo } = loadUpdateConfig();
  if (!owner || !repo) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (e) {
    return; // modulo non presente in questa build
  }
  autoUpdater.setFeedURL({ provider: 'github', owner, repo });
  autoUpdater.autoDownload = false;
  autoUpdater.disableDifferentialDownload = true;

  autoUpdater.on('update-available', async (info) => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Scarica', 'Più tardi'],
      defaultId: 0,
      title: 'Aggiornamento disponibile',
      message: `È disponibile la versione ${info.version} di Flight Finder. Scaricarla ora?`,
    });
    if (response === 0) autoUpdater.downloadUpdate().catch(() => {});
  });

  let progressWin = null;
  function showProgress(percent) {
    const pct = Math.round(Math.max(0, Math.min(100, percent || 0)));
    if (!win.isDestroyed()) {
      win.setProgressBar(pct / 100);
      win.setTitle(`Flight Finder — scaricamento aggiornamento ${pct}%`);
    }
    if (!progressWin || progressWin.isDestroyed()) {
      progressWin = new BrowserWindow({
        width: 420, height: 150, resizable: false, minimizable: false,
        maximizable: false, title: 'Aggiornamento Flight Finder',
        autoHideMenuBar: true, parent: win.isDestroyed() ? undefined : win,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      progressWin.setMenuBarVisibility(false);
      progressWin.on('closed', () => { progressWin = null; });
    }
    const html = '<!doctype html><meta charset="utf-8"><body style="font-family:Segoe UI,Arial,sans-serif;background:#111827;color:#f9fafb;margin:24px">' +
      '<div style="font-size:16px;margin-bottom:14px">Scaricamento aggiornamento… ' + pct + '%</div>' +
      '<div style="height:16px;background:#374151;border-radius:8px;overflow:hidden">' +
      '<div style="height:100%;width:' + pct + '%;background:#38bdf8;transition:width .3s"></div></div></body>';
    progressWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(() => {});
    if (!progressWin.isVisible()) progressWin.show();
  }
  function hideProgress() {
    if (progressWin && !progressWin.isDestroyed()) progressWin.close();
    progressWin = null;
    if (!win.isDestroyed()) {
      win.setProgressBar(-1);
      win.setTitle('Flight Finder');
    }
  }

  autoUpdater.on('download-progress', (progress) => {
    showProgress(progress.percent || 0);
  });

  autoUpdater.on('update-downloaded', async () => {
    hideProgress();
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Riavvia e installa', 'Al prossimo avvio'],
      defaultId: 0,
      title: 'Aggiornamento pronto',
      message: 'Aggiornamento scaricato. Riavviare ora per installarlo?',
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  autoUpdater.on('error', (err) => {
    hideProgress();
    dialog.showMessageBox(win, {
      type: 'warning',
      title: 'Aggiornamento Flight Finder',
      message: 'Aggiornamento non riuscito',
      detail: 'Lo scaricamento non è andato a buon fine. Controlla la connessione e riprova chiudendo e riaprendo Flight Finder, oppure scarica l\'installer dalla pagina GitHub.',
      buttons: ['Ho capito'],
    }).catch(() => {});
  });

  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 15 * 60 * 1000);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  let mainWindow = null;

  function isLocalUrl(url) {
    return url.startsWith('file://');
  }

  function handleExternal(url) {
    if (!url || isLocalUrl(url) || url === 'about:blank') return;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:', 'newsky:'].includes(parsed.protocol)) return;
    } catch { return; }
    shell.openExternal(url).catch(() => {});
  }

  ipcMain.handle('flight-finder:open-external', async (_event, url) => {
    try {
      const parsed = new URL(String(url || ''));
      if (!['http:', 'https:'].includes(parsed.protocol)) return { ok: false };
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch { return { ok: false }; }
  });

  
function registerNewskyProtocol() {
  if (process.platform !== 'win32') return;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(local, 'Programs', 'Newsky', 'Newsky.exe'),
    path.join(local, 'Newsky', 'Newsky.exe'),
    'C:\\Program Files\\Newsky\\Newsky.exe',
    'C:\\Program Files (x86)\\Newsky\\Newsky.exe',
  ];
  const exe = candidates.find((c) => { try { return fs.existsSync(c); } catch { return false; } });
  if (!exe) return;
  const run = (args) => execFile('reg', args, () => {});
  run(['add', 'HKCU\\Software\\Classes\\newsky', '/ve', '/d', 'URL:Newsky Protocol', '/f']);
  run(['add', 'HKCU\\Software\\Classes\\newsky', '/v', 'URL Protocol', '/d', '', '/f']);
  run(['add', 'HKCU\\Software\\Classes\\newsky\\DefaultIcon', '/ve', '/d', exe + ',0', '/f']);
  run(['add', 'HKCU\\Software\\Classes\\newsky\\shell\\open\\command', '/ve', '/d', '"' + exe + '" "%1"', '/f']);
}

const FENIX_DOCUMENTS_DIR = 'C:\\ProgramData\\Fenix\\EFB\\Documents';

function safeFenixFilename(filename) {
  const base = path.basename(String(filename || 'Flight-Finder-Briefing.md'))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .trim();
  const safe = base || 'Flight-Finder-Briefing.md';
  return /\.(md|pdf)$/i.test(safe) ? safe : `${safe}.md`;
}

ipcMain.handle('flight-finder:save-fenix-document', async (_event, payload) => {
  const filename = safeFenixFilename(payload && payload.filename);
  const content = payload && payload.content;
  if (typeof content !== 'string' || content.length > 2_000_000) {
    return { ok: false, error: 'invalid-content' };
  }

  const targetPath = path.join(FENIX_DOCUMENTS_DIR, filename);
  try {
    await fs.promises.mkdir(FENIX_DOCUMENTS_DIR, { recursive: true });
    await fs.promises.writeFile(targetPath, content, 'utf8');
    return { ok: true, path: targetPath };
  } catch (error) {
    // Se Windows blocca la scrittura diretta, apri comunque la finestra
    // di salvataggio gia' posizionata nella cartella documenti del Fenix,
    // mai sul Desktop.
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salva briefing per Fenix EFB',
      defaultPath: targetPath,
      filters: [
        { name: 'Documento Fenix EFB', extensions: ['md', 'pdf'] },
        { name: 'Tutti i file', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true, error: String(error && error.message || error) };
    }
    await fs.promises.mkdir(path.dirname(result.filePath), { recursive: true });
    await fs.promises.writeFile(result.filePath, content, 'utf8');
    return { ok: true, path: result.filePath };
  }
});

function createWindow() {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 900,
      minWidth: 900,
      minHeight: 650,
      title: 'Flight Finder',
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(__dirname, 'preload.js'),
      },
    });
    mainWindow.setMenuBarVisibility(false);
    mainWindow.loadFile(path.join(__dirname, 'index.html'));

    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (!isLocalUrl(url)) {
        event.preventDefault();
        handleExternal(url);
      }
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isLocalUrl(url)) return { action: 'allow' };
      handleExternal(url);
      return { action: 'deny' };
    });

    mainWindow.on('closed', () => { mainWindow = null; });

    setupAutoUpdate(mainWindow);
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => { registerNewskyProtocol(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
