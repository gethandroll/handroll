// Makes one app's Android app out of the ready-made one (native/kit/shell), and the key that signs it, in the owner's
// browser. It runs in the frame at /phone-app/sign, which can send nothing, so this file asks the network for nothing
// and imports nothing. The formats are the least of each that Android and Google Play read.

/** The ready-made app's ID, which is nowhere in a filled-in one. */
const SHELL_ID = 'app.handroll.shell';
const MANIFEST = 'base/manifest/AndroidManifest.xml';
const RESOURCES = 'base/resources.pb';
const PICTURES = {
  icon: 'base/res/mipmap-xxxhdpi-v4/icon.png',
  icon_front: 'base/res/drawable-nodpi-v4/icon_front.png',
  splash: 'base/res/drawable-nodpi-v4/splash.png',
};

const utf8 = (text) => new TextEncoder().encode(text);
const text = (bytes) => new TextDecoder().decode(bytes);
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// ---- zip ----

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = ~0;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
};
/** Little-endian numbers, each given with its width in bytes. */
const little = (...fields) => {
  const out = [];
  for (const [value, width] of fields) for (let i = 0; i < width; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 255);
  return new Uint8Array(out);
};

/** A zip's files by their names, in its order. */
export async function unzip(zipped) {
  const v = new DataView(zipped.buffer, zipped.byteOffset, zipped.length);
  let end = zipped.length - 22;
  while (v.getUint32(end, true) !== 0x06054b50) end--;
  const files = new Map();
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const [size, nameLength, extra, comment] = [v.getUint32(at + 20, true), ...[28, 30, 32].map((o) => v.getUint16(at + o, true))];
    const local = v.getUint32(at + 42, true);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = zipped.subarray(start, start + size);
    const packed = v.getUint16(at + 10, true) !== 0;
    files.set(text(zipped.subarray(at + 46, at + 46 + nameLength)), packed ? await through(data, new DecompressionStream('deflate-raw')) : data);
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

/** The files as a zip, every one dated January 1, 2025, so that nothing says when it was made. */
export async function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const path = utf8(name);
    const packed = await through(data, new CompressionStream('deflate-raw'));
    // Version, UTF-8 names, deflate, time, date, checksum and sizes, which the two headers share.
    const about = little([20, 2], [0x800, 2], [8, 2], [0, 2], [0x5a21, 2], [crc32(data), 4], [packed.length, 4], [data.length, 4], [path.length, 2], [0, 2]);
    const local = join(little([0x04034b50, 4]), about, path, packed);
    central.push(join(little([0x02014b50, 4], [20, 2]), about, little([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), path));
    locals.push(local);
    offset += local.length;
  }
  const index = join(...central);
  const count = central.length;
  return join(...locals, index, little([0x06054b50, 4], [0, 4], [count, 2], [count, 2], [index.length, 4], [offset, 4], [0, 2]));
}

// ---- protocol buffers: the manifest and the resources of a bundle, as Google's Resources.proto numbers their fields ----

const varint = (value) => {
  const out = [];
  let n = BigInt(value);
  do {
    const seven = Number(n & 127n);
    n >>= 7n;
    out.push(n ? seven | 128 : seven);
  } while (n);
  return new Uint8Array(out);
};

/** A message as its fields in order, `[number, wire type, value]`: a BigInt for type 0, else the bytes. */
function decode(bytes) {
  const fields = [];
  let at = 0;
  const number = () => {
    let value = 0n;
    for (let shift = 0n; ; shift += 7n) {
      const byte = bytes[at++];
      value |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) return value;
    }
  };
  const take = (n) => bytes.subarray(at, (at += n));
  while (at < bytes.length) {
    const key = Number(number());
    const type = key & 7;
    fields.push([key >> 3, type, type === 0 ? number() : take(type === 2 ? Number(number()) : type === 5 ? 4 : 8)]);
  }
  return fields;
}
const encode = (fields) =>
  join(
    ...fields.flatMap(([field, type, value]) => {
      const key = varint((field << 3) | type);
      return type === 0 ? [key, varint(value)] : type === 2 ? [key, varint(value.length), value] : [key, value];
    }),
  );
const message = (field, fields) => [field, 2, encode(fields)];
const field = (fields, number) => fields.find(([n]) => n === number)?.[2];
const string = (fields, number) => text(field(fields, number) ?? new Uint8Array());
const put = (fields, [number, type, value]) => [...fields.filter(([n]) => n !== number), [number, type, value]];
/** The message with every submessage `number` changed by `change`. */
const each = (fields, number, change) => fields.map((f) => (f[0] === number ? message(number, change(decode(f[2]))) : f));

/** A compiled value: an Item that is a string, or a number of one of Primitive's kinds. */
const stringItem = (value) => [message(2, [[1, 2, utf8(value)]])];
const numberItem = (kind, value) => [message(7, [[kind, 0, value]])];

/** The manifest with this ID wherever the ready-made app's was, and this version. */
function manifest(bytes, id, version) {
  // XmlAttribute: 2 its name, 3 its value as text, 6 as compiled.
  const attribute = (a) => {
    const name = string(a, 2);
    if (name === 'versionCode') return put(put(a, [3, 2, utf8(`${version}`)]), message(6, numberItem(6, version)));
    const value = name === 'versionName' ? `${version}` : string(a, 3).replaceAll(SHELL_ID, id);
    if (value === string(a, 3)) return a;
    const said = put(a, [3, 2, utf8(value)]);
    return field(a, 6) ? put(said, message(6, stringItem(value))) : said;
  };
  // XmlNode: 1 an element, whose 4 are its attributes and 5 the nodes in it.
  const node = (n) => each(n, 1, (element) => each(each(element, 4, attribute), 5, node));
  return encode(node(decode(bytes)));
}

/** The resources under this ID, with these compiled values in place of the ready-made app's, by type and name. */
function resources(bytes, id, values) {
  const left = new Set(Object.entries(values).flatMap(([type, named]) => Object.keys(named).map((name) => `${type}/${name}`)));
  // ResourceTable: 2 packages (2 the ID), 3 types (2 the name), 3 entries (2 the name), 6 values by configuration, 2 a value, 4 its item.
  const table = each(decode(bytes), 2, (pack) =>
    each(put(pack, [2, 2, utf8(id)]), 3, (type) =>
      each(type, 3, (entry) => {
        const item = values[string(type, 2)]?.[string(entry, 2)];
        if (!item) return entry;
        left.delete(`${string(type, 2)}/${string(entry, 2)}`);
        return each(entry, 6, (configured) => each(configured, 2, (value) => put(value, message(4, item))));
      }),
    ),
  );
  if (left.size) throw new Error(`The ready-made app has no ${[...left].join(', ')}`);
  return encode(table);
}

// ---- DER: certificates, signatures and key files ----

const der = (tag, ...parts) => {
  const body = join(...parts);
  const size = [];
  for (let n = body.length; n; n >>>= 8) size.unshift(n & 255);
  return join(new Uint8Array(body.length < 128 ? [tag, body.length] : [tag, 128 | size.length, ...size]), body);
};
const seq = (...parts) => der(0x30, ...parts);
const set = (...parts) => der(0x31, ...parts);
const octets = (bytes) => der(4, bytes);
const NULL = der(5);
/** A whole number of zero or more, given as itself or as its bytes. */
const integer = (n) => {
  const bytes = typeof n === 'number' ? new Uint8Array(n < 128 ? [n] : [n >>> 24, n >>> 16, n >>> 8, n]) : n;
  const from = Math.max(
    0,
    bytes.findIndex((b) => b),
  );
  return der(2, new Uint8Array(bytes[from] & 128 ? [0] : []), bytes.subarray(from));
};
const oid = (dotted) => {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [a * 40 + b];
  for (let n of rest) {
    const part = [n & 127];
    while ((n >>>= 7)) part.unshift((n & 127) | 128);
    out.push(...part);
  }
  return der(6, new Uint8Array(out));
};
/** What DER bytes hold: each value with its tag, its body, and all of it. Throws where the bytes end too soon. */
function read(bytes) {
  const values = [];
  let at = 0;
  while (at < bytes.length) {
    const start = at;
    const tag = bytes[at++];
    let size = bytes[at++];
    if (size & 128) {
      let more = size & 127;
      for (size = 0; more > 0; more--) size = size * 256 + bytes[at++];
    }
    if (!(at + size <= bytes.length)) throw new Error('cut short');
    values.push({ tag, body: bytes.subarray(at, at + size), whole: bytes.subarray(start, at + size) });
    at += size;
  }
  return values;
}
/** The value reached by these positions, each inside the one before. */
const inside = (bytes, ...path) => path.reduce((value, i) => read(value.body)[i], { body: bytes });

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const SHA_256 = seq(oid('2.16.840.1.101.3.4.2.1'), NULL);
const RSA_KEY = seq(oid('1.2.840.113549.1.1.1'), NULL);
const RSA_SHA_256 = seq(oid('1.2.840.113549.1.1.11'), NULL);
const DATA = oid('1.2.840.113549.1.7.1');
/** The certificate's subject says nothing of anyone: it is made before the app's name is known, and it is in every copy. */
const SUBJECT = seq(set(seq(oid('2.5.4.3'), der(12, utf8('Android app')))));

const signed = async (key, bytes) => new Uint8Array(await crypto.subtle.sign(RSA, key, bytes));

/** A key and its certificate, good until 2056: Google Play asks for one past 2033. */
export async function newKey() {
  const pair = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const serial = random(8);
  serial[0] = (serial[0] & 63) | 64;
  const valid = seq(der(23, utf8('250101000000Z')), der(24, utf8('20560101000000Z')));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const body = seq(der(0xa0, integer(2)), integer(serial), RSA_SHA_256, SUBJECT, valid, SUBJECT, spki);
  const signature = der(3, new Uint8Array(1), await signed(pair.privateKey, body));
  return { cert: seq(body, RSA_SHA_256, signature), secret: pair.privateKey };
}

/** The certificate's SHA-256, in 64 lower-case hex digits. */
export const digest = async (key) => [...(await sha256(key.cert))].map((b) => b.toString(16).padStart(2, '0')).join('');

// ---- the key file: PKCS #12, which Java and Android's own tools open too ----
//
// The key and the certificate are each under AES-256 with a key drawn from the password (PBKDF2). It has no checksum
// over the whole (a "MAC"): that is optional, and the one old tools read is far quicker to guess a password against.

const PBES2 = oid('1.2.840.113549.1.5.13');
const PBKDF2 = oid('1.2.840.113549.1.5.12');
const HMAC_SHA_256 = seq(oid('1.2.840.113549.2.9'), NULL);
const AES_256 = oid('2.16.840.1.101.3.4.1.42');
const ENCRYPTED = oid('1.2.840.113549.1.7.6');
const KEY_BAG = oid('1.2.840.113549.1.12.10.1.2');
const CERT_BAG = oid('1.2.840.113549.1.12.10.1.3');
const X509 = oid('1.2.840.113549.1.9.22.1');
const ROUNDS = 600_000;

async function cipher(password, salt, iv, use) {
  const from = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, from, { name: 'AES-CBC', length: 256 }, false, [use]);
  return async (bytes) => new Uint8Array(await crypto.subtle[use]({ name: 'AES-CBC', iv }, key, bytes));
}
const method = (salt, iv) => seq(PBES2, seq(seq(PBKDF2, seq(octets(salt), integer(ROUNDS), HMAC_SHA_256)), seq(AES_256, octets(iv))));
async function lock(password, bytes) {
  const [salt, iv] = [random(16), random(16)];
  return { how: method(salt, iv), what: await (await cipher(password, salt, iv, 'encrypt'))(bytes) };
}
/** Opens what `lock` made. `how` is its method, which is held to be exactly one this file writes. */
async function unlock(password, how, what) {
  const salt = inside(how, 0, 1, 0, 1, 0).body;
  const iv = inside(how, 0, 1, 1, 1).body;
  if (!same(method(salt, iv), how)) throw new Error('another method');
  return (await cipher(password, salt, iv, 'decrypt'))(what);
}

/** The key as a file, under the name `upload` in it. */
export async function saveKey(key, password) {
  const names = set(
    seq(oid('1.2.840.113549.1.9.20'), set(der(30, new Uint8Array([...'upload'].flatMap((c) => [0, c.charCodeAt(0)]))))),
    seq(oid('1.2.840.113549.1.9.21'), set(octets(await sha256(key.cert)))),
  );
  const secret = await lock(password, new Uint8Array(await crypto.subtle.exportKey('pkcs8', key.secret)));
  const cert = await lock(password, seq(seq(CERT_BAG, der(0xa0, seq(X509, der(0xa0, octets(key.cert)))), names)));
  const contents = seq(
    seq(DATA, der(0xa0, octets(seq(seq(KEY_BAG, der(0xa0, seq(secret.how, octets(secret.what))), names))))),
    seq(ENCRYPTED, der(0xa0, seq(integer(0), seq(DATA, cert.how, der(0x80, cert.what))))),
  );
  return seq(integer(3), seq(DATA, der(0xa0, octets(contents))));
}

const NOT_OURS = 'This is not a key file saved from this page, or part of it is missing. Its name ends in .p12.';
const WONT_OPEN = "That password doesn't open this file. If you are sure of the password, the file is damaged: use another copy of it.";

/** The key in a file that `saveKey` made. */
export async function openKey(file, password) {
  let locked;
  try {
    const contents = inside(file, 0, 1, 1, 0).body;
    const secret = inside(contents, 0, 0, 1, 0, 0, 0, 1, 0);
    const cert = inside(contents, 0, 1, 1, 0, 1);
    locked = [
      [read(secret.body)[0].whole, read(secret.body)[1].body],
      [read(cert.body)[1].whole, read(cert.body)[2].body],
    ];
  } catch {
    throw new Error(NOT_OURS);
  }
  let opened;
  try {
    opened = await Promise.all(locked.map(([how, what]) => unlock(password, how, what)));
  } catch (error) {
    throw new Error(error.name === 'OperationError' ? WONT_OPEN : NOT_OURS, { cause: error });
  }
  try {
    const cert = inside(opened[1], 0, 0, 1, 0, 1, 0).body;
    const secret = await crypto.subtle.importKey('pkcs8', opened[0], RSA, true, ['sign']);
    // The certificate's own public key takes what this key signs, so the two belong together and neither is damaged.
    const holder = await crypto.subtle.importKey('spki', inside(cert, 0, 0, 6).whole, RSA, false, ['verify']);
    const test = random(32);
    if (!(await crypto.subtle.verify(RSA, holder, await signed(secret, test), test))) throw new Error('not a pair');
    if (!(await crypto.subtle.verify(RSA, holder, inside(cert, 0, 2).body.subarray(1), inside(cert, 0, 0).whole))) throw new Error('damaged');
    return { cert, secret };
  } catch (error) {
    throw new Error(WONT_OPEN, { cause: error });
  }
}

// ---- the signature: a signed jar, which is what Google Play takes ----

const base64 = (bytes) => btoa(String.fromCharCode(...bytes));
/** One line of a jar's manifest: at most 72 bytes, going on after a line break and a space. */
const line = (said) => {
  const bytes = utf8(said);
  const parts = [bytes.subarray(0, 70), utf8('\r\n')];
  for (let at = 70; at < bytes.length; at += 69) parts.push(utf8(' '), bytes.subarray(at, at + 69), utf8('\r\n'));
  return join(...parts);
};

async function sign(files, key) {
  const entries = await Promise.all(
    [...files].map(async ([name, data]) => [name, join(line(`Name: ${name}`), line(`SHA-256-Digest: ${base64(await sha256(data))}`), utf8('\r\n'))]),
  );
  const list = join(utf8('Manifest-Version: 1.0\r\n\r\n'), ...entries.map(([, entry]) => entry));
  const signature = join(
    utf8('Signature-Version: 1.0\r\n'),
    line(`SHA-256-Digest-Manifest: ${base64(await sha256(list))}`),
    utf8('\r\n'),
    ...(await Promise.all(entries.map(async ([name, entry]) => join(line(`Name: ${name}`), line(`SHA-256-Digest: ${base64(await sha256(entry))}`), utf8('\r\n'))))),
  );
  // Who signed (the certificate's issuer and number), how, and the signature itself.
  const [, serial] = read(inside(key.cert, 0, 0).body);
  const signer = seq(integer(1), seq(SUBJECT, serial.whole), SHA_256, RSA_KEY, octets(await signed(key.secret, signature)));
  const block = seq(oid('1.2.840.113549.1.7.2'), der(0xa0, seq(integer(1), set(SHA_256), seq(DATA), der(0xa0, key.cert), set(signer))));
  return new Map([['META-INF/MANIFEST.MF', list], ['META-INF/UPLOAD.SF', signature], ['META-INF/UPLOAD.RSA', block], ...files]);
}

/** The ready-made app `shell` as this one, signed: an Android App Bundle. */
export async function fill(shell, app, key) {
  const files = await unzip(shell);
  for (const name of files.keys()) if (/^(META-INF|BUNDLE-METADATA)\//.test(name)) files.delete(name);
  for (const name of [MANIFEST, RESOURCES, ...Object.values(PICTURES)]) if (!files.has(name)) throw new Error(`The ready-made app has no ${name}`);
  const site = `https://${app.host}`;
  const vouches = [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'web', site } }];
  const strings = { app_name: app.name, launch_url: `${site}/`, host: app.host, asset_statements: JSON.stringify(vouches), provider: `${app.package}.files` };
  files.set(MANIFEST, manifest(files.get(MANIFEST), app.package, app.version));
  files.set(
    RESOURCES,
    resources(files.get(RESOURCES), app.package, {
      string: Object.fromEntries(Object.entries(strings).map(([name, value]) => [name, stringItem(value)])),
      // Primitive's 9 is a colour with its opacity first, which is whole.
      color: { accent: numberItem(9, Number.parseInt(`ff${app.accent.slice(1)}`, 16)) },
    }),
  );
  for (const [name, path] of Object.entries(PICTURES)) files.set(path, app.icons[name]);
  return zip(await sign(files, key));
}
