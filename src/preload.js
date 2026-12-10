'use strict';
// Ponte segura entre a interface e o processo principal.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('idlehub', {
  call: (name, ...args) => ipcRenderer.invoke('call', name, args),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onSound: (cb) => ipcRenderer.on('sound', (_e, kind) => cb(kind)),
  onGoogleLogin: (cb) => ipcRenderer.on('google-login', (_e, id) => cb(id)),
});
