import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const MAX_READ_BYTES = 128 * 1024 * 1024;
const MAX_DECOMP_BYTES = 192 * 1024 * 1024;

function readExact(fd, pos, len) {
  const buf = Buffer.allocUnsafe(len);
  let got = 0;
  while (got < len) {
    const n = readSync(fd, buf, got, len - got, pos + got);
    if (n <= 0) break;
    got += n;
  }
  return got === len ? buf : buf.subarray(0, got);
}

function readNStr(buf, off) {
  let end = off;
  while (end < buf.length && buf[end] !== 0) end++;
  return [buf.subarray(off, end).toString('utf8'), end + 1];
}

function lz4DecompressBlock(src, targetLen) {
  if (targetLen <= 0 || targetLen > MAX_DECOMP_BYTES) {
    throw new Error('LZ4 target size out of bounds');
  }
  const dst = Buffer.allocUnsafe(targetLen);
  let ip = 0;
  let op = 0;
  const sLen = src.length;
  while (ip < sLen) {
    const token = src[ip++];
    let litLen = token >> 4;
    if (litLen === 15) {
      let b;
      do {
        if (ip >= sLen) throw new Error('LZ4 truncated literal length');
        b = src[ip++];
        litLen += b;
      } while (b === 255);
    }
    if (ip + litLen > sLen || op + litLen > targetLen) {
      throw new Error('LZ4 literal overflow');
    }
    src.copy(dst, op, ip, ip + litLen);
    ip += litLen;
    op += litLen;
    if (ip >= sLen) break;

    if (ip + 2 > sLen) throw new Error('LZ4 truncated offset');
    const offset = src[ip] | (src[ip + 1] << 8);
    ip += 2;
    if (offset === 0 || offset > op) throw new Error('LZ4 invalid offset');

    let matchLen = (token & 0x0f) + 4;
    if ((token & 0x0f) === 15) {
      let b;
      do {
        if (ip >= sLen) throw new Error('LZ4 truncated match length');
        b = src[ip++];
        matchLen += b;
      } while (b === 255);
    }
    if (op + matchLen > targetLen) throw new Error('LZ4 match overflow');

    let ref = op - offset;
    for (let i = 0; i < matchLen; i++) {
      dst[op++] = dst[ref++];
    }
  }
  return dst.subarray(0, op);
}

// 轻量无依赖 PNG 编码器（仅用于 RGBA8888 纹理直转 PNG）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodeRgbaToPng(rgba, srcW, srcH, imgW, imgH, maxOutW = 1920) {
  const w = Math.min(srcW, imgW || srcW);
  const h = Math.min(srcH, imgH || srcH);
  const scale = w > maxOutW ? maxOutW / w : 1;
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const stride = outW * 4 + 1;
  const raw = Buffer.allocUnsafe(stride * outH);
  for (let y = 0; y < outH; y++) {
    const sy = Math.min(h - 1, Math.floor(y / scale));
    const rowOff = y * stride;
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < outW; x++) {
      const sx = Math.min(w - 1, Math.floor(x / scale));
      const si = (sy * srcW + sx) * 4;
      const di = rowOff + 1 + x * 4;
      raw[di] = rgba[si];
      raw[di + 1] = rgba[si + 1];
      raw[di + 2] = rgba[si + 2];
      raw[di + 3] = rgba[si + 3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(outW, 0);
  ihdr.writeUInt32BE(outH, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = deflateSync(raw, { level: 3 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function detectImageMagic(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: '.png', mime: 'image/png' };
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
      && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return { ext: '.gif', mime: 'image/gif' };
  return null;
}

function parsePkgIndex(fd, fileSize) {
  // 先读前 256KB 解析索引；不够再扩到 4MB
  let headSize = Math.min(fileSize, 256 * 1024);
  let head = readExact(fd, 0, headSize);
  if (head.length < 16) return null;
  const magicLen = head.readUInt32LE(0);
  if (magicLen <= 0 || magicLen > 32) return null;
  const magic = head.subarray(4, 4 + magicLen).toString('utf8');
  if (!magic.startsWith('PKGV')) return null;

  let off = 4 + magicLen;
  const count = head.readUInt32LE(off);
  off += 4;
  if (count <= 0 || count > 20000) return null;

  if (count * 64 > headSize && fileSize > headSize) {
    headSize = Math.min(fileSize, 8 * 1024 * 1024);
    head = readExact(fd, 0, headSize);
  }

  const entries = [];
  for (let i = 0; i < count; i++) {
    if (off + 4 > head.length) return null;
    const nLen = head.readUInt32LE(off);
    off += 4;
    if (nLen <= 0 || nLen > 1024 || off + nLen + 8 > head.length) return null;
    const name = head.subarray(off, off + nLen).toString('utf8');
    off += nLen;
    const eOff = head.readUInt32LE(off);
    off += 4;
    const eSize = head.readUInt32LE(off);
    off += 4;
    entries.push({ name, offset: eOff, size: eSize });
  }
  return { magic, dataStart: off, entries };
}

function parseTexHeader(buf) {
  let p = 0;
  const [m1, p1] = readNStr(buf, p); p = p1;
  if (!m1.startsWith('TEXV')) return null;
  const [m2, p2] = readNStr(buf, p); p = p2;
  if (!m2.startsWith('TEXI')) return null;
  if (p + 28 > buf.length) return null;

  const texFormat = buf.readInt32LE(p); p += 4;
  const flags = buf.readInt32LE(p); p += 4;
  const texW = buf.readInt32LE(p); p += 4;
  const texH = buf.readInt32LE(p); p += 4;
  const imgW = buf.readInt32LE(p); p += 4;
  const imgH = buf.readInt32LE(p); p += 4;
  p += 4; // unkInt0

  const [m3, p3] = readNStr(buf, p); p = p3;
  if (!m3.startsWith('TEXB')) return null;
  if (p + 4 > buf.length) return null;
  const imgCount = buf.readInt32LE(p); p += 4;
  let freeFmt = -1;
  if (m3 === 'TEXB0003' || m3 === 'TEXB0004') {
    freeFmt = buf.readInt32LE(p); p += 4;
  }
  if (m3 === 'TEXB0004') {
    p += 4; // isVideoMp4
  }
  if (p + 12 > buf.length) return null;
  const mipCount = buf.readInt32LE(p); p += 4;
  const mipW = buf.readInt32LE(p); p += 4;
  const mipH = buf.readInt32LE(p); p += 4;
  let isLz4 = 0;
  let decompSize = 0;
  if (m3 !== 'TEXB0001') {
    if (p + 8 > buf.length) return null;
    isLz4 = buf.readInt32LE(p); p += 4;
    decompSize = buf.readInt32LE(p); p += 4;
  }
  if (p + 4 > buf.length) return null;
  const byteSize = buf.readInt32LE(p); p += 4;
  return {
    m3, texFormat, flags, texW, texH, imgW, imgH, imgCount,
    freeFmt, mipCount, mipW, mipH, isLz4, decompSize, byteSize, dataOffset: p,
  };
}

/**
 * 从 Wallpaper Engine 的 scene.pkg 中提取最高清的主背景图。
 * 成功返回 { buffer, ext, mime, width, height, sourceEntry }，无法提取返回 null。
 */
export function extractSceneHdImage(projectDir) {
  const pkgPath = join(projectDir, 'scene.pkg');
  if (!existsSync(pkgPath)) return null;

  let fd = null;
  try {
    const fileSize = statSync(pkgPath).size;
    fd = openSync(pkgPath, 'r');
    const idx = parsePkgIndex(fd, fileSize);
    if (!idx) return null;

    // 过滤候选主背景 .tex，排除 mask/normal/effect/particle/lut 等辅助纹理
    const texEntries = idx.entries
      .filter((e) => {
        const lower = e.name.toLowerCase();
        if (!lower.endsWith('.tex')) return false;
        if (e.size < 16 * 1024 || e.size > MAX_READ_BYTES) return false;
        if (/\/(masks?|effects?|particles?|shaders?|sprites?|cursors?|luts?)\//i.test(lower)) return false;
        if (/(mask|normal|noise|ripple|glow|bloom|lut|brush|particle|cursor|shadow)\b/i.test(lower)) return false;
        return true;
      })
      .sort((a, b) => b.size - a.size)
      .slice(0, 8);

    // 读取前 128 字节头，按实际分辨率排序，优先选大尺寸主图
    const scored = [];
    for (const entry of texEntries) {
      const absOff = idx.dataStart + entry.offset;
      if (absOff + entry.size > fileSize) continue;
      const head = readExact(fd, absOff, Math.min(entry.size, 256));
      const info = parseTexHeader(head);
      if (!info || info.imgW < 640 || info.imgH < 360) continue;
      const area = info.imgW * info.imgH;
      scored.push({ entry, absOff, info, area });
    }
    scored.sort((a, b) => b.area - a.area);

    for (const cand of scored) {
      const { entry, absOff, info } = cand;
      const payloadStart = absOff + info.dataOffset;
      const payloadLen = info.byteSize;
      if (payloadLen <= 0 || payloadStart + payloadLen > fileSize) continue;

      const rawPayload = readExact(fd, payloadStart, payloadLen);
      let decoded = rawPayload;
      if (info.isLz4 === 1) {
        try {
          decoded = lz4DecompressBlock(rawPayload, info.decompSize);
        } catch {
          continue;
        }
      }

      // 情况 1：内嵌原生 JPG / PNG / WebP / GIF（最常见，占绝大多数 2K/4K scene）
      const magic = detectImageMagic(decoded);
      if (magic) {
        return {
          buffer: decoded,
          ext: magic.ext,
          mime: magic.mime,
          width: info.imgW,
          height: info.imgH,
          sourceEntry: entry.name,
        };
      }

      // 情况 2：原始 RGBA8888 (texFormat === 0)
      if (info.texFormat === 0 && info.mipW > 0 && info.mipH > 0 && decoded.length >= info.mipW * info.mipH * 4) {
        const pngBuf = encodeRgbaToPng(decoded, info.mipW, info.mipH, info.imgW, info.imgH, 1920);
        return {
          buffer: pngBuf,
          ext: '.png',
          mime: 'image/png',
          width: Math.min(info.imgW, 1920),
          height: Math.round(info.imgH * Math.min(1, 1920 / info.imgW)),
          sourceEntry: entry.name,
        };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch {}
    }
  }
}
