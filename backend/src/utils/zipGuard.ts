import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

export const ZIP_LIMITS = {
  maxEntries: 500,
  maxTotalUncompressedBytes: 50 * 1024 * 1024, // 50 MB
  maxSingleEntryBytes: 25 * 1024 * 1024, // 25 MB
  maxCompressionRatio: 100,
  parseTimeoutMs: 15_000,
} as const;

/**
 * Inspects a ZIP/XLSX buffer's Central Directory before passing it to ExcelJS/unzipper.
 * Rejects path-traversal entry names, excessive entry counts, zip bombs (compression ratio),
 * and oversized decompressed payloads without allocating or extracting files to disk.
 */
export function validateXlsxZipBuffer(buffer: Buffer): void {
  if (buffer.length < 22 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Invalid XLSX archive header');
  }

  // Locate End of Central Directory (last 64KB + 22 bytes)
  const searchStart = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Corrupt XLSX archive: missing ZIP end-of-central-directory');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > ZIP_LIMITS.maxEntries) {
    throw new Error(`XLSX archive exceeds maximum entry limit (${ZIP_LIMITS.maxEntries})`);
  }
  if (cdOffset + cdSize > buffer.length) {
    throw new Error('Corrupt XLSX archive: central directory out of bounds');
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CD_SIG) {
      throw new Error('Corrupt XLSX archive: invalid central directory entry');
    }

    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    if (cursor + 46 + nameLen > buffer.length) {
      throw new Error('Corrupt XLSX archive: entry filename out of bounds');
    }

    const entryName = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    if (
      entryName.includes('\0') ||
      entryName.startsWith('/') ||
      entryName.startsWith('\\') ||
      entryName.includes('\\') ||
      entryName.split('/').some((seg) => seg === '..')
    ) {
      throw new Error('Unsafe path detected inside XLSX archive');
    }

    if (uncompressedSize > ZIP_LIMITS.maxSingleEntryBytes) {
      throw new Error('XLSX archive entry exceeds maximum decompressed size');
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > ZIP_LIMITS.maxTotalUncompressedBytes) {
      throw new Error('XLSX archive exceeds maximum total decompressed size (50 MB)');
    }

    if (
      uncompressedSize > 1024 * 1024 &&
      (compressedSize === 0 || uncompressedSize / compressedSize > ZIP_LIMITS.maxCompressionRatio)
    ) {
      throw new Error('XLSX archive rejected due to excessive compression ratio');
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }
}

export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const SPREADSHEET_ML_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

function normalizeSpreadsheetXml(xml: string): { xml: string; changed: boolean } {
  let out = xml;
  let changed = false;

  const nsMatch = out.match(
    new RegExp(`xmlns:([a-zA-Z0-9_]+)=["']${SPREADSHEET_ML_NS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`)
  );
  if (nsMatch) {
    const pfx = nsMatch[1];
    out = out
      .replace(new RegExp(`<${pfx}:`, 'g'), '<')
      .replace(new RegExp(`</${pfx}:`, 'g'), '</')
      .replace(
        new RegExp(`xmlns:${pfx}=(["'])${SPREADSHEET_ML_NS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g'),
        `xmlns="${SPREADSHEET_ML_NS}"`
      );
    changed = true;
  }

  // ExcelJS misparses OOXML t="d" ISO-8601 date cells by calling parseFloat() on "2026-01-01..."
  if (out.includes('t="d"')) {
    const converted = out.replace(
      /<c([^>]*?)\bt="d"([^>]*)>\s*<v>([^<]+)<\/v>\s*<\/c>/g,
      (_m, before: string, after: string, val: string) => {
        const cleanDate = val.trim().slice(0, 10);
        return `<c${before}t="inlineStr"${after}><is><t>${cleanDate}</t></is></c>`;
      }
    );
    if (converted !== out) {
      out = converted;
      changed = true;
    }
  }

  return { xml: out, changed };
}

/**
 * Normalizes valid XLSX archives (e.g., files using prefixed `<x:workbook>` namespaces
 * or OOXML `t="d"` ISO date cells) so ExcelJS can parse them reliably.
 */
export function normalizeXlsxBufferForExcelJS(buffer: Buffer): Buffer {
  const searchStart = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return buffer;

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  interface ZipEntry {
    nameBytes: Buffer;
    method: number;
    crc32: number;
    dosTime: number;
    dosDate: number;
    data: Buffer;
  }

  const entries: ZipEntry[] = [];
  let anyChanged = false;
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CD_SIG) return buffer;

    const method = buffer.readUInt16LE(cursor + 10);
    const dosTime = buffer.readUInt16LE(cursor + 12);
    const dosDate = buffer.readUInt16LE(cursor + 14);
    const crc32 = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameBytes = buffer.subarray(cursor + 46, cursor + 46 + nameLen);
    const entryName = nameBytes.toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== LFH_SIG) {
      return buffer;
    }
    const lfhNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    if (dataStart + compressedSize > buffer.length) return buffer;

    const rawSlice = buffer.subarray(dataStart, dataStart + compressedSize);
    let uncompressed: Buffer;
    if (method === 0) {
      uncompressed = rawSlice;
    } else if (method === 8) {
      uncompressed = zlib.inflateRawSync(rawSlice);
    } else {
      return buffer;
    }

    if (entryName.endsWith('.xml')) {
      const { xml, changed } = normalizeSpreadsheetXml(uncompressed.toString('utf8'));
      if (changed) {
        anyChanged = true;
        const xmlBuf = Buffer.from(xml, 'utf8');
        const compressed = zlib.deflateRawSync(xmlBuf);
        entries.push({
          nameBytes,
          method: 8,
          crc32: zlib.crc32(xmlBuf) >>> 0,
          dosTime,
          dosDate,
          data: compressed,
        });
        continue;
      }
    }

    entries.push({
      nameBytes,
      method,
      crc32,
      dosTime,
      dosDate,
      data: rawSlice,
    });
  }

  if (!anyChanged) return buffer;

  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const uncompressedSize =
      entry.method === 0 ? entry.data.length : zlib.inflateRawSync(entry.data).length;
    const lfh = Buffer.alloc(30 + entry.nameBytes.length);
    lfh.writeUInt32LE(LFH_SIG, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(entry.method, 8);
    lfh.writeUInt16LE(entry.dosTime, 10);
    lfh.writeUInt16LE(entry.dosDate, 12);
    lfh.writeUInt32LE(entry.crc32, 14);
    lfh.writeUInt32LE(entry.data.length, 18);
    lfh.writeUInt32LE(uncompressedSize, 22);
    lfh.writeUInt16LE(entry.nameBytes.length, 26);
    lfh.writeUInt16LE(0, 28);
    entry.nameBytes.copy(lfh, 30);

    const cdh = Buffer.alloc(46 + entry.nameBytes.length);
    cdh.writeUInt32LE(CD_SIG, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(entry.method, 10);
    cdh.writeUInt16LE(entry.dosTime, 12);
    cdh.writeUInt16LE(entry.dosDate, 14);
    cdh.writeUInt32LE(entry.crc32, 16);
    cdh.writeUInt32LE(entry.data.length, 20);
    cdh.writeUInt32LE(uncompressedSize, 24);
    cdh.writeUInt16LE(entry.nameBytes.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);
    entry.nameBytes.copy(cdh, 46);

    localParts.push(lfh, entry.data);
    cdParts.push(cdh);
    offset += lfh.length + entry.data.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}
