const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('flightFinderDesktop', {
  saveFenixDocument: (filename, content) =>
    ipcRenderer.invoke('flight-finder:save-fenix-document', { filename, content }),
});
