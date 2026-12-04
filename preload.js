'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  openDialog: () => ipcRenderer.invoke('repo:open-dialog'),
  openRepo: (p) => ipcRenderer.invoke('repo:open', p),
  initRepo: () => ipcRenderer.invoke('repo:init'),
  clone: (url) => ipcRenderer.invoke('repo:clone', url),
  recent: () => ipcRenderer.invoke('repo:recent'),
  repoState: () => ipcRenderer.invoke('repo:state'),
  git: (args) => ipcRenderer.invoke('git', args),
  copy: (text) => ipcRenderer.invoke('clipboard', text),
  reveal: (rel) => ipcRenderer.invoke('reveal', rel),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
});
