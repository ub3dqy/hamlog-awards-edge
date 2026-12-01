(() => {
  'use strict';

  if (globalThis.hamlogCertificateFormat) return;

  const pdf = Object.freeze({
    id: 'pdf', label: 'PDF', mime: 'application/pdf', prefix: Object.freeze([0x25, 0x50, 0x44, 0x46, 0x2d])
  });
  const jpg = Object.freeze({
    id: 'jpg', label: 'JPG', mime: 'image/jpeg', prefix: Object.freeze([0xff, 0xd8, 0xff]),
    suffix: Object.freeze([0xff, 0xd9])
  });

  function get(value) {
    return value === 'jpg' ? jpg : pdf;
  }

  function matches(bytes, signature) {
    return signature.every((byte, index) => bytes[index] === byte);
  }

  globalThis.hamlogCertificateFormat = Object.freeze({get, matches, maxBytes: 24 * 1024 * 1024});
})();
