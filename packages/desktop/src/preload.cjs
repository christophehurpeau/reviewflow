"use strict";

// CommonJS: the preload of a sandboxed page can be nothing else.
const { contextBridge, ipcRenderer } = require("electron");

// Read by packages/app-expo/src/services/desktopBridge.ts, which has the types.
contextBridge.exposeInMainWorld("reviewflowDesktop", {
  platform: process.platform,
  getUpdate: () => ipcRenderer.invoke("get-update"),
  onUpdate: (listener) => {
    const onUpdate = () => {
      listener();
    };
    ipcRenderer.on("update", onUpdate);
    return () => {
      ipcRenderer.removeListener("update", onUpdate);
    };
  },
  applyUpdate: async () => {
    const failure = await ipcRenderer.invoke("apply-update");
    if (failure !== null) throw new Error(failure);
  },
});
