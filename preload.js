const { contextBridge, ipcRenderer, webUtils } = require('electron');
const api = {}; ['open', 'browse', 'find', 'setRoot', 'pickFolder', 'sales', 'readSales', 'view', 'pending', 'addPending', 'removePending', 'flipUrgent', 'dgaStatus', 'dgaSignIn', 'dgaSignOut', 'dgaFind', 'dgaPending', 'jobs', 'jobSend', 'jobCancel', 'jobMoved', 'jobDropChecks', 'openFolder', 'update', 'settings', 'setting', 'folder', 'guard', 'sample', 'home', 'projects', 'project', 'trail', 'pack', 'history', 'openProject', 'deadline', 'saveDeadline', 'calc', 'print', 'copy', 'claude', 'cmpFile', 'cmpProject', 'cmpRun', 'note', 'timeline', 'timeSum', 'timeWhy', 'timeCopy', 'insTry', 'insAsk', 'insNote', 'brief', 'briefDue', 'briefSet', 'askOpen', 'askClose', 'rec', 'recKey', 'recLink', 'recForget', 'recMode', 'recPart', 'recSince', 'recCheck', 'recAdd', 'recSkip', 'recSolve', 'recBack', 'recOpen'].forEach((n) => { api[n] = (a) => ipcRenderer.invoke(n, a); });
api.pathOf = (f) => { try { return webUtils.getPathForFile(f); } catch (_e) { return ''; } };
api.onUpdate = (fn) => ipcRenderer.on('update', (_e, s) => fn(s));
api.onAsk = (fn) => ipcRenderer.on('ask', (_e, q) => fn(q));
api.onShown = (fn) => ipcRenderer.on('shown', () => fn());
api.onRecords = (fn) => ipcRenderer.on('records', () => fn());
contextBridge.exposeInMainWorld('ma', api);
