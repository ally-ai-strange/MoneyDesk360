class EventEmitter { constructor() { this._h = {}; } on(e, f) { (this._h[e] = this._h[e] || []).push(f); return this; } off(e, f) { this._h[e] = (this._h[e] || []).filter(x => x !== f); return this; } emit(e, ...a) { (this._h[e] || []).forEach(f => { try { f(...a); } catch (err) { console.error(err); } }); return true; } }
module.exports = EventEmitter; module.exports.EventEmitter = EventEmitter;
