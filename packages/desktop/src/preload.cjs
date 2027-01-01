"use strict";

// CommonJS: the preload of a sandboxed page can be nothing else.
const { contextBridge, ipcRenderer } = require("electron");

/** how many of the page's listeners are there */
let commandListeners = 0;
const listenToCommands = (change) => {
  commandListeners += change;
  ipcRenderer.send("listen-to-commands", commandListeners > 0);
};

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
  onCommand: (listener) => {
    const onCommand = (_event, command) => {
      listener(command);
    };
    ipcRenderer.on("command", onCommand);
    listenToCommands(1);
    return () => {
      ipcRenderer.removeListener("command", onCommand);
      listenToCommands(-1);
    };
  },
  onFullScreen: (listener) => {
    const onFullScreen = (_event, isFullScreen) => {
      listener(isFullScreen);
    };
    ipcRenderer.on("full-screen", onFullScreen);
    // at once: the page would otherwise move as it opens
    listener(ipcRenderer.sendSync("is-full-screen"));
    return () => {
      ipcRenderer.removeListener("full-screen", onFullScreen);
    };
  },
});
