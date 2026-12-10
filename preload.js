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
  gitignoreRead: () => ipcRenderer.invoke('gitignore:read'),
  gitignoreWrite: (content) => ipcRenderer.invoke('gitignore:write', content),
  repoMarkers: () => ipcRenderer.invoke('repo:markers'),
  dashConfig: () => ipcRenderer.invoke('dash:config'),
  dashAddFolder: (f) => ipcRenderer.invoke('dash:add-folder', f),
  dashRemoveFolder: (f) => ipcRenderer.invoke('dash:remove-folder', f),
  dashScan: () => ipcRenderer.invoke('dash:scan'),
  dashGit: (repo, args) => ipcRenderer.invoke('dash:git', repo, args),
  dashInfo: (repo, changed) => ipcRenderer.invoke('dash:info', repo, changed),
  dashSync: (repo, action) => ipcRenderer.invoke('dash:sync', repo, action),
  conflictLoad: (rel) => ipcRenderer.invoke('conflict:load', rel),
  conflictWrite: (rel, content) => ipcRenderer.invoke('conflict:write', rel, content),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
});
