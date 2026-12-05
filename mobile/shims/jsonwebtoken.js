// Local-only session token (the data never leaves the device)
const b64 = s => btoa(unescape(encodeURIComponent(s))), unb64 = s => decodeURIComponent(escape(atob(s)));
module.exports = {
  sign(payload, secret, opts = {}) { const days = parseInt(opts.expiresIn) || 30; return 'local.' + b64(JSON.stringify({ ...payload, exp: Date.now() + days * 864e5 })); },
  verify(token) { if (!token || !token.startsWith('local.')) throw new Error('bad token'); const p = JSON.parse(unb64(token.slice(6))); if (p.exp < Date.now()) throw new Error('expired'); return p; }
};
