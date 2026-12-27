'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('sonora', {
  platform: process.platform,
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    close: () => ipcRenderer.invoke('window:close'),
    hideToTray: () => ipcRenderer.invoke('window:hideToTray'),
    setFullscreen: (flag) => ipcRenderer.invoke('window:setFullscreen', !!flag),
    isFullscreen: () => ipcRenderer.invoke('window:isFullscreen'),
    onFullscreenChange: (callback) => {
      const listener = (_event, value) => callback(!!value);
      ipcRenderer.on('window:fullscreen', listener);
      return () => ipcRenderer.removeListener('window:fullscreen', listener);
    },
    onMaximized: (callback) => {
      const listener = (_event, value) => callback(!!value);
      ipcRenderer.on('window:maximized', listener);
      return () => ipcRenderer.removeListener('window:maximized', listener);
    },
  },
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  getProviders: () => ipcRenderer.invoke('music:providers'),
  search: (query, opts) => ipcRenderer.invoke('music:searchDeep', query, opts || {}),
  searchPlaylists: (query, opts) => ipcRenderer.invoke('music:searchPlaylists', query, opts || {}),
  importPlaylist: (payload) => ipcRenderer.invoke('music:importPlaylist', payload || {}),
  getImportedPlaylists: () => ipcRenderer.invoke('music:listImportedPlaylists'),
  refreshImportedPlaylist: (key) => ipcRenderer.invoke('music:refreshImportedPlaylist', key),
  removeImportedPlaylist: (key) => ipcRenderer.invoke('music:removeImportedPlaylist', key),
  resolveStream: (track) => ipcRenderer.invoke('music:resolve', track),
  getDownloads: () => ipcRenderer.invoke('music:getDownloads'),
  getLyrics: (track) => ipcRenderer.invoke('music:getLyrics', track),
  getTrackMedia: (track, opts) => ipcRenderer.invoke('music:getTrackMedia', track || {}, opts || {}),
  setPlayerState: (playing) => ipcRenderer.invoke('player:state', !!playing),
  downloadTrack: (track, requestId) => ipcRenderer.invoke('music:download', { ...(track || {}), requestId: requestId || '' }),
  deleteDownload: (uid) => ipcRenderer.invoke('music:deleteDownload', uid),
  showItemInFolder: (filePath) => ipcRenderer.invoke('music:showItemInFolder', filePath),
  pickImage: (kind) => ipcRenderer.invoke('appearance:pickImage', kind),
  readDesktopWallpaper: () => ipcRenderer.invoke('appearance:readDesktopWallpaper'),
  onDownloadProgress: (callback) => {
    const listener = (_event, data) => callback(data || {});
    ipcRenderer.on('music:downloadProgress', listener);
    return () => ipcRenderer.removeListener('music:downloadProgress', listener);
  },
  onDownloadStatus: (callback) => {
    const listener = (_event, data) => callback(data || {});
    ipcRenderer.on('music:downloadStatus', listener);
    return () => ipcRenderer.removeListener('music:downloadStatus', listener);
  },
  getSettings: () => ipcRenderer.invoke('music:getSettings'),
  saveSettings: (payload) => ipcRenderer.invoke('music:saveSettings', payload),
  getAppSettings: () => ipcRenderer.invoke('settings:get'),
  saveAppSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  chooseDirectory: (kind) => ipcRenderer.invoke('settings:chooseDirectory', kind),
  clearAppCache: () => ipcRenderer.invoke('settings:clearCache'),
  openSettingsFolder: (kind) => ipcRenderer.invoke('settings:openFolder', kind),
  onTrayCommand: (callback) => {
    const listener = (_event, cmd) => callback(cmd);
    ipcRenderer.on('tray:command', listener);
    return () => ipcRenderer.removeListener('tray:command', listener);
  },
  onNavigate: (callback) => {
    const listener = (_event, route) => callback(route);
    ipcRenderer.on('ui:navigate', listener);
    return () => ipcRenderer.removeListener('ui:navigate', listener);
  },
  openExternal: (url) => ipcRenderer.invoke('music:openExternal', url),
  importDialog: (mode) => ipcRenderer.invoke('music:importDialog', mode),
  importPaths: (paths) => ipcRenderer.invoke('music:importPaths', paths),
  getPathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch (_) { return ''; }
  },
});
