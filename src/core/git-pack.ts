// The bytes git wants, made as streams so that a file is never held whole: a git object id, and the pack that carries
// objects to a repo's receive-pack. Only src/core/git.ts calls it.
//
// A pack is the header ("PACK", version 2, the object count), then each object's type-and-size header followed by its
// zlib data, then the SHA-1 of everything before. A file is read from storage twice: once for its id, which a tree
// needs before the pack can start, and once into the pack. Both reads are pulled by whoever takes the bytes at the other end.

/** One object of a pack. A blob is a stream opened when the pack reaches it and read once, so a retry opens a new one; its `size` is checked against what the stream gives. */
export type PackObject = { type: 'tree' | 'commit'; body: Uint8Array } | { type: 'blob'; size: number; open: () => Promise<ReadableStream<Uint8Array>> };

const TYPES = { commit: 1, tree: 2, blob: 3 } as const;
const text = new TextEncoder();
const noop = () => {};
// The type of `crypto` in this program is the browser's, which has no DigestStream.
const sha1 = () => new (crypto as unknown as { DigestStream: typeof DigestStream }).DigestStream('SHA-1');
const hex = (digest: ArrayBuffer) => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * A source read chunk by chunk, which fails when its bytes are not `size`: a count that is off would make a pack git
 * cannot read, and a file that is not the size recorded for it is a fault to name, not to pack.
 */
function counted(source: ReadableStream<Uint8Array>, size: number) {
  const reader = source.getReader();
  let got = 0;
  return {
    /** The next chunk, or null at the end. */
    async next() {
      const { done, value } = await reader.read();
      if (done) {
        if (got !== size) throw new Error(`A file gave ${got} bytes, not the ${size} it was said to have`);
        return null;
      }
      got += value.byteLength;
      if (got > size) throw new Error(`A file gave more than the ${size} bytes it was said to have`);
      return value;
    },
    cancel: (reason?: unknown) => reader.cancel(reason).catch(noop),
  };
}

/**
 * A source as zlib, the form git keeps objects in, read a chunk at a time by whoever takes them. workerd's
 * CompressionStream takes every write at once whether or not anyone reads what it makes (measured: 25 MB written
 * before the first byte was read), and makes its output a moment after a write, so nothing in the stream says when to
 * stop feeding it. So two loops watch what is waiting: one feeds the compressor and one reads its output, and both
 * pause while `AHEAD` bytes of output wait for the caller. What is held is that, and the output of one chunk.
 */
const AHEAD = 262_144;
function deflated(source: ReadableStream<Uint8Array>, size: number) {
  const input = counted(source, size);
  const compress = new CompressionStream('deflate');
  const writer = compress.writable.getWriter();
  const output = compress.readable.getReader();
  const waiting: Uint8Array[] = [];
  let held = 0;
  let over = false; // the compressor has given all its output
  let stopped = false;
  let failure: { error: unknown } | null = null;
  let wake = noop;
  let changed = new Promise<void>((resolve) => (wake = resolve));
  const notify = () => {
    wake();
    changed = new Promise<void>((resolve) => (wake = resolve));
  };
  const room = async () => {
    while (held >= AHEAD && !stopped) await changed;
  };
  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      if (!stopped) failure ??= { error };
    }
    notify();
  };

  void run(async () => {
    for (let chunk = await input.next(); chunk; chunk = await input.next()) {
      await writer.write(chunk as Uint8Array<ArrayBuffer>);
      await room();
      if (stopped) return;
    }
    await writer.close();
  });
  void run(async () => {
    for (;;) {
      await room();
      const { done, value } = await output.read();
      if (done || stopped) break;
      waiting.push(value);
      held += value.byteLength;
      notify();
    }
    over = true;
  });

  return {
    async read(): Promise<ReadableStreamReadResult<Uint8Array>> {
      for (;;) {
        if (failure) throw failure.error;
        const value = waiting.shift();
        if (value) {
          held -= value.byteLength;
          notify();
          return { done: false, value };
        }
        if (over || stopped) return { done: true, value: undefined };
        await changed;
      }
    },
    cancel(reason?: unknown) {
      stopped = true;
      void input.cancel(reason);
      writer.abort(reason).catch(noop);
      output.cancel(reason).catch(noop);
      notify();
    },
  };
}

/** The id git gives an object: the SHA-1 of "<type> <size>\0" and the body. */
export async function objectId(type: 'tree' | 'commit', body: Uint8Array): Promise<string> {
  const head = text.encode(`${type} ${body.byteLength}\0`);
  const whole = new Uint8Array(head.byteLength + body.byteLength);
  whole.set(head);
  whole.set(body, head.byteLength);
  return hex(await crypto.subtle.digest('SHA-1', whole));
}

/** The id of a blob of `size` bytes, read from `body` as it is hashed. Fails when the stream does not hold exactly `size` bytes. */
export async function blobId(size: number, body: ReadableStream<Uint8Array>): Promise<string> {
  const digest = sha1();
  digest.digest.catch(noop); // an aborted digest rejects, and the failure the caller hears is the one thrown below
  const writer = digest.getWriter();
  const input = counted(body, size);
  try {
    await writer.write(text.encode(`blob ${size}\0`));
    for (let chunk = await input.next(); chunk; chunk = await input.next()) await writer.write(chunk);
    await writer.close();
  } catch (error) {
    void input.cancel(error);
    writer.abort(error).catch(noop);
    throw error;
  }
  return hex(await digest.digest);
}

/** An object's header in a pack: its type in three bits, then its size in a variable-length number, four bits in the first byte and seven in each after. */
function header(type: keyof typeof TYPES, size: number) {
  const out = [(TYPES[type] << 4) | (size % 16)];
  for (size = Math.floor(size / 16); size > 0; size = Math.floor(size / 128)) {
    out[out.length - 1]! |= 0x80;
    out.push(size % 128);
  }
  return Uint8Array.from(out);
}

/**
 * The pack of `objects` as a stream. Nothing is read from a source until the stream's reader asks for bytes, and then
 * only as much as makes the next chunk. Cancelling the stream cancels the source being read; a source that fails, or
 * is not the size said, fails the stream and is cancelled too.
 */
export function packStream(objects: PackObject[]): ReadableStream<Uint8Array> {
  const digest = sha1();
  digest.digest.catch(noop);
  const sum = digest.getWriter();
  let next = -1; // the object to start; -1 before the header is sent
  let current: ReturnType<typeof deflated> | null = null; // the object being sent
  let stopped = false;

  const send = async (controller: ReadableStreamDefaultController<Uint8Array>, chunk: Uint8Array) => {
    await sum.write(chunk); // the chunk is hashed before it is handed on, so a reader that takes the buffer cannot change what was hashed
    controller.enqueue(chunk);
  };
  const stop = (reason: unknown) => {
    stopped = true;
    current?.cancel(reason);
    current = null;
    sum.abort(reason).catch(noop);
  };

  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          // A pull that sends nothing would never be called again, so it goes on until it has sent a chunk.
          while (!stopped) {
            if (current) {
              const { done, value } = await current.read();
              if (stopped) return;
              if (done) current = null;
              else return await send(controller, value);
            } else if (next === -1) {
              const head = new Uint8Array(12);
              head.set(text.encode('PACK'));
              new DataView(head.buffer).setUint32(4, 2);
              new DataView(head.buffer).setUint32(8, objects.length);
              next = 0;
              return await send(controller, head);
            } else if (next === objects.length) {
              await sum.close();
              controller.enqueue(new Uint8Array(await digest.digest));
              return controller.close();
            } else {
              const object = objects[next++]!;
              const size = object.type === 'blob' ? object.size : object.body.byteLength;
              const source = object.type === 'blob' ? await object.open() : new Blob([object.body as Uint8Array<ArrayBuffer>]).stream();
              if (stopped) return void source.cancel().catch(noop); // cancelled while it was opening
              current = deflated(source, size);
              return await send(controller, header(object.type, size));
            }
          }
        } catch (error) {
          // A cancel can fail a read that was waiting, and that failure is not news.
          if (stopped) return;
          stop(error);
          throw error;
        }
      },
      cancel: stop,
    },
    { highWaterMark: 0 },
  );
}
