const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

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
    if (!progressWin || progressWin.isDestroyed()) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'Aggiornamento Flight Finder',
        message: 'Scaricamento in corso',
        detail: 'Attendi qualche minuto: quando lo scaricamento finisce ti chiederò di riavviare per installare l\'aggiornamento. Non chiudere l\'app.',
        buttons: ['Ho capito'],
      }).catch(() => {});
    }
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
    if (!url || isLocalUrl(url)) return;
    shell.openExternal(url).catch(() => {});
  }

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

  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
