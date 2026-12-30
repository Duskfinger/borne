const { contextBridge, ipcRenderer } = require('electron');
const on = ch => fn => { const h = (_, ...a) => fn(...a); ipcRenderer.on(ch, h); return () => ipcRenderer.off(ch, h); };
contextBridge.exposeInMainWorld('borne', {
  os: process.platform,
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('api', name, ...args); if (r.error) throw new Error(r.error); return r.value; },
  onProgress: on('progress'), onImported: on('imported'), onDevices: on('bt'),
  pick: id => ipcRenderer.send('bt-pick', id), want: name => ipcRenderer.send('bt-want', name), auto: kind => ipcRenderer.send('bt-auto', kind),
});
