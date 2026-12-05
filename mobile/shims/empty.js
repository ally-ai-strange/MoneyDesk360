module.exports = new Proxy({}, { get: () => () => { throw new Error('Not available in the offline app'); } });
