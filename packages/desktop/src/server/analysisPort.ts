/**
 * Gives the sdk's bindings worker the ipc it has when forked, over the port
 * received from the main process. Imported before it: it answers as it loads.
 */
const connected = Promise.withResolvers<Electron.MessagePortMain>();

process.send = (message: unknown): boolean => {
  connected.promise
    .then((port) => {
      port.postMessage(message);
    })
    .catch(console.error);
  return true;
};

process.parentPort.once("message", ({ ports: [port] }) => {
  if (!port) throw new Error("no port to answer on");
  port.on("message", ({ data }) => {
    process.emit("message", data, undefined);
  });
  // the server is gone
  port.on("close", () => {
    // oxlint-disable-next-line unicorn/no-process-exit -- it waits for jobs forever
    process.exit();
  });
  port.start();
  connected.resolve(port);
});
