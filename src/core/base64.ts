/** Bytes as unpadded base64url. */
export const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** 256 random bits, as text that needs no escaping in a URL. */
export const randomText = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
