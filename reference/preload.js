'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pcpNative', {
  pickFolder: function () { return ipcRenderer.invoke('pcp:pickFolder'); },
  defaultBackupDir: function () { return ipcRenderer.invoke('pcp:defaultBackupDir'); },
});
