const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("umay", {
  toggleFullscreen: () => ipcRenderer.invoke("toggle-fullscreen"),
  isDesktop: true,
});
