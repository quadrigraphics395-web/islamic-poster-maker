export function createCmykRasterClient() {
  const worker = new Worker(new URL("./cmykRaster.worker.js", import.meta.url), { type: "module" });
  let nextId = 0;
  const pending = new Map();
  worker.onmessage = ({ data }) => {
    const task = pending.get(data.id);
    if (!task) return;
    pending.delete(data.id);
    if (data.ok) task.resolve(data.result);
    else task.reject(new Error(data.error || "CMYK raster processing failed."));
  };
  worker.onerror = (event) => {
    for (const task of pending.values()) task.reject(new Error(event.message || "CMYK raster worker failed."));
    pending.clear();
  };
  return {
    request(type, payload = {}, transfer = []) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, type, payload }, transfer);
      });
    },
    terminate() {
      worker.terminate();
      for (const task of pending.values()) task.reject(new Error("CMYK raster worker was closed."));
      pending.clear();
    },
  };
}
