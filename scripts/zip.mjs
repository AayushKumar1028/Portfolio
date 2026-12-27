/* Minimal ZIP writer and reader — standard deflate, no dependencies.
 *
 * `npm run deploy:zip` needs a real .zip archive (cPanel's extractor expects
 * the ZIP format), and the project has no npm packages, so the handful of
 * bytes a ZIP needs are written here: local file headers, a central
 * directory and an end-of-central-directory record. Entries are stored with
 * deflate when that is smaller, otherwise uncompressed. buildZip() writes
 * explicit sizes and CRC-32 values up front, so no data descriptors are used
 * and any unzip tool (Info-ZIP, Windows Explorer, cPanel) can read it.
 *
 * readZipEntries() parses an archive back, inflates each entry and verifies
 * its size and CRC-32, so package-deploy.mjs can prove the file it wrote is
 * complete before anyone uploads it.
 */

import { deflateRawSync, inflateRawSync } from "node:zlib";

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (IEEE 802.3), the checksum ZIP uses. */
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** MS-DOS time and date fields (2-second resolution, local time). */
function dosDateTime(when) {
  const year = Math.max(1980, when.getFullYear());
  return {
    time: ((when.getHours() & 0x1f) << 11) | ((when.getMinutes() & 0x3f) << 5) | ((when.getSeconds() >> 1) & 0x1f),
    date: (((year - 1980) & 0x7f) << 9) | (((when.getMonth() + 1) & 0x0f) << 5) | (when.getDate() & 0x1f),
  };
}

/**
 * Build a ZIP archive.
 * @param {Array<{ name: string, data: Buffer, mtime?: Date }>} files
 *   Entry names use forward slashes, relative to the archive root.
 * @returns {Buffer}
 */
export function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name.replace(/\\/g, "/"), "utf8");
    if (name.length > 0xffff) throw new Error(`zip entry name is too long: ${file.name}`);

    const data = file.data;
    const checksum = crc32(data);
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const { time, date } = dosDateTime(file.mtime ?? new Date());

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4); // version needed to extract: 2.0
    local.writeUInt16LE(0x0800, 6); // general purpose flags: UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra field length

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(0x031e, 4); // made by: UNIX, version 3.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); // extra field length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number start
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attributes: file mode 0644
    central.writeUInt32LE(offset, 42);

    localParts.push(local, name, body);
    centralParts.push(central, name);
    offset += local.length + name.length + body.length;
  }

  if (files.length > 0xffff) throw new Error("too many files for a single ZIP archive");

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD_SIG, 0);
  end.writeUInt16LE(0, 4); // this disk
  end.writeUInt16LE(0, 6); // disk with central directory
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirectory, end]);
}

/**
 * Read a ZIP archive back and verify every entry.
 * Throws when the archive is truncated or corrupt, or when an entry's size or
 * CRC-32 does not match its data.
 * @param {Buffer} buffer
 * @returns {Array<{ name: string, size: number, data: Buffer }>}
 */
export function readZipEntries(buffer) {
  let endAt = -1;
  for (let i = buffer.length - 22; i >= 0; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      endAt = i;
      break;
    }
  }
  if (endAt === -1) throw new Error("not a zip archive: no end-of-central-directory record");

  const count = buffer.readUInt16LE(endAt + 10);
  let ptr = buffer.readUInt32LE(endAt + 16);
  const entries = [];

  for (let i = 0; i < count; i += 1) {
    if (ptr + 46 > buffer.length || buffer.readUInt32LE(ptr) !== CENTRAL_SIG) {
      throw new Error("corrupt zip archive: bad central directory header");
    }

    const method = buffer.readUInt16LE(ptr + 10);
    const expectedCrc = buffer.readUInt32LE(ptr + 16);
    const compressedSize = buffer.readUInt32LE(ptr + 20);
    const size = buffer.readUInt32LE(ptr + 24);
    const nameLength = buffer.readUInt16LE(ptr + 28);
    const extraLength = buffer.readUInt16LE(ptr + 30);
    const commentLength = buffer.readUInt16LE(ptr + 32);
    const localAt = buffer.readUInt32LE(ptr + 42);
    const name = buffer.subarray(ptr + 46, ptr + 46 + nameLength).toString("utf8");

    if (localAt + 30 > buffer.length || buffer.readUInt32LE(localAt) !== LOCAL_SIG) {
      throw new Error(`corrupt zip archive: bad local header for ${name}`);
    }
    const localNameLength = buffer.readUInt16LE(localAt + 26);
    const localExtraLength = buffer.readUInt16LE(localAt + 28);
    const start = localAt + 30 + localNameLength + localExtraLength;
    if (start + compressedSize > buffer.length) {
      throw new Error(`zip archive is truncated before the end of ${name}`);
    }

    const raw = buffer.subarray(start, start + compressedSize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`zip entry ${name} uses unsupported compression method ${method}`);

    if (data.length !== size) throw new Error(`zip entry ${name} has the wrong size after unpacking`);
    if (crc32(data) !== expectedCrc) throw new Error(`zip entry ${name} failed its CRC-32 check`);

    entries.push({ name, size, data });
    ptr += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}
