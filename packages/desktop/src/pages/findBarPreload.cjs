"use strict";

// CommonJS: the preload of a sandboxed page can be nothing else.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("findBar", {
  find: (text) => {
    ipcRenderer.send("find", text);
  },
  step: (forward) => {
    ipcRenderer.send("find-step", forward);
  },
  close: () => {
    ipcRenderer.send("find-close");
  },
  onOpen: (listener) => {
    ipcRenderer.on("find-open", () => {
      listener();
    });
  },
  onResult: (listener) => {
    ipcRenderer.on("find-result", (_event, result) => {
      listener(result);
    });
  },
});
