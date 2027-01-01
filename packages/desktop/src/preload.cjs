"use strict";

// CommonJS: the preload of a sandboxed page can be nothing else.
const { contextBridge } = require("electron");

// All that the page can reach of the computer, as `window.desktop`.
contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
});
