import fs from 'node:fs';
import path from 'node:path';
import { AppError, newId, sha256Hex } from '../core/errors.js';
import { requireSlug, sanitizeFilename } from '../core/validation.js';
import { recordAudit } from '../core/audit.js';

const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const DANGEROUS_TEXT_RE = /<script[\s>]|<!doctype\s+html|<svg[\s>]|javascript\s*:/i;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_META_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);

/**
 * Resolves the deepest existing ancestor with fs.realpathSync so symlinks/junctions
 * cannot escape `uploadsRoot` even when the leaf subdirectory does not yet exist.
 */
function assertContainedRealPath(uploadsRoot, candidatePath) {
  fs.mkdirSync(uploadsRoot, { recursive: true });
  const realRoot = fs.realpathSync(uploadsRoot);
  const resolvedCandidate = path.resolve(candidatePath);
  if (!resolvedCandidate.startsWith(path.resolve(uploadsRoot) + path.sep)) {
    throw new AppError(400, 'INVALID_PATH', 'Upload destination escapes storage root.');
  }
  let probe = resolvedCandidate;
  const tail = [];
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    tail.unshift(path.basename(probe));
    probe = parent;
  }
  const realBase = fs.realpathSync(probe);
  const realFinal = path.join(realBase, ...tail);
  if (!realFinal.startsWith(realRoot + path.sep)) {
    throw new AppError(400, 'SYMLINK_ESCAPE_BLOCKED', 'Upload destination resolves outside storage root.');
  }
  return realFinal;
}

/**
 * Strips JPEG APP1-APP15 (EXIF/XMP/IPTC/GPS) and COM segments cleanly.
 * Rejects malformed JPEGs rather than silently retaining GPS/metadata.
 */
export function stripJpegMetadata(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new AppError(415, 'METADATA_STRIP_FAILED', 'Invalid JPEG header.');
  }
  const out = [Buffer.from([0xff, 0xd8])];
  let i = 2;
  while (i < buffer.length) {
    if (buffer[i] !== 0xff) {
      throw new AppError(415, 'METADATA_STRIP_FAILED', 'Malformed JPEG marker structure.');
    }
    while (i < buffer.length && buffer[i] === 0xff) i += 1;
    if (i >= buffer.length) break;
    const marker = buffer[i];
    i += 1;
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0xda) {
      // SOS (Start of Scan): append remainder verbatim.
      out.push(Buffer.from([0xff, 0xda]), buffer.subarray(i));
      break;
    }
    if (i + 2 > buffer.length) {
      throw new AppError(415, 'METADATA_STRIP_FAILED', 'Truncated JPEG segment length.');
    }
    const segLen = buffer.readUInt16BE(i);
    if (segLen < 2 || i + segLen > buffer.length) {
      throw new AppError(415, 'METADATA_STRIP_FAILED', 'Corrupt JPEG segment length.');
    }
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) {
      out.push(Buffer.from([0xff, marker]), buffer.subarray(i, i + segLen));
    }
    i += segLen;
  }
  const cleaned = Buffer.concat(out);
  if (cleaned.includes(Buffer.from('Exif\0\0')) || cleaned.includes(Buffer.from('http://ns.adobe.com/xap/'))) {
    throw new AppError(415, 'METADATA_STRIP_FAILED', 'Residual EXIF/XMP metadata detected after stripping.');
  }
  return cleaned;
}

/**
 * Strips PNG metadata chunks (eXIf, tEXt, zTXt, iTXt). Rejects malformed PNGs.
 */
export function stripPngMetadata(buffer) {
  if (buffer.length < 16 || !buffer.subarray(0, 8).equals(PNG_SIG)) {
    throw new AppError(415, 'METADATA_STRIP_FAILED', 'Invalid PNG signature.');
  }
  const out = [PNG_SIG];
  let i = 8;
  let sawEnd = false;
  while (i + 8 <= buffer.length) {
    const len = buffer.readUInt32BE(i);
    const type = buffer.subarray(i + 4, i + 8).toString('ascii');
    const chunkEnd = i + 12 + len;
    if (chunkEnd > buffer.length) {
      throw new AppError(415, 'METADATA_STRIP_FAILED', 'Truncated PNG chunk.');
    }
    if (!PNG_META_CHUNKS.has(type)) {
      out.push(buffer.subarray(i, chunkEnd));
    }
    i = chunkEnd;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) {
    throw new AppError(415, 'METADATA_STRIP_FAILED', 'PNG missing IEND chunk.');
  }
  return Buffer.concat(out);
}

const ALLOWED_SIGNATURES = [
  { ext: '.pdf', mime: 'application/pdf', check: (b) => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  { ext: '.png', mime: 'image/png', check: (b) => b.subarray(0, 8).equals(PNG_SIG), sanitize: stripPngMetadata },
  { ext: '.jpg', mime: 'image/jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, sanitize: stripJpegMetadata },
  { ext: '.jpeg', mime: 'image/jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, sanitize: stripJpegMetadata },
  {
    ext: '.csv',
    mime: 'text/csv',
    check: (b) => !b.includes(0) && !DANGEROUS_TEXT_RE.test(b.toString('utf8')),
  },
  {
    ext: '.txt',
    mime: 'text/plain',
    check: (b) => !b.includes(0) && !DANGEROUS_TEXT_RE.test(b.toString('utf8')),
  },
  {
    ext: '.json',
    mime: 'application/json',
    check: (b) => {
      if (b.includes(0)) return false;
      try {
        JSON.parse(b.toString('utf8'));
        return true;
      } catch {
        return false;
      }
    },
  },
];

/**
 * Validates uploads for slug safety, realpath containment, size, MIME, magic bytes,
 * full-buffer dangerous text patterns, and strips JPEG/PNG metadata before persistence.
 * Note: No antivirus/malware scanner is installed (`scan_status = 'BASIC_CHECKED'`).
 */
export function storeValidatedUpload(db, { projectId, uploaderId, filename, buffer, declaredMime, uploadsDir, maxBytes = DEFAULT_MAX_UPLOAD_BYTES }) {
  const safeProjectId = requireSlug(projectId, 'projectId');
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_UPLOAD', 'Upload buffer is empty.');
  }
  if (buffer.length > maxBytes) {
    throw new AppError(413, 'UPLOAD_TOO_LARGE', `Upload exceeds ${maxBytes} byte limit.`);
  }
  const safeName = sanitizeFilename(filename);
  const ext = path.extname(safeName).toLowerCase();
  const rule = ALLOWED_SIGNATURES.find((r) => r.ext === ext);
  if (!rule) {
    throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', `Extension ${ext || '(none)'} is not permitted.`);
  }
  if (declaredMime && declaredMime !== rule.mime) {
    throw new AppError(415, 'MIME_MISMATCH', `Declared MIME ${declaredMime} does not match extension ${ext}.`);
  }
  if (!rule.check(buffer)) {
    throw new AppError(415, 'MAGIC_BYTE_MISMATCH', `File content does not match expected ${ext} signature or contains unsafe markup.`);
  }

  const cleanBuffer = rule.sanitize ? rule.sanitize(buffer) : buffer;
  const id = newId('upl');
  const digest = sha256Hex(cleanBuffer);
  const storedKey = `${safeProjectId}/${id}.bin`;
  const targetPath = assertContainedRealPath(uploadsDir, path.resolve(uploadsDir, storedKey));

  let fileWritten = false;
  try {
    db.transaction(() => {
      db.run(
        `INSERT INTO file_uploads (id, project_id, uploader_id, original_name, stored_key, mime_type, size_bytes, sha256, visibility, scan_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PRIVATE', 'BASIC_CHECKED')`,
        [id, safeProjectId, uploaderId, safeName, storedKey, rule.mime, cleanBuffer.length, digest],
      );
      recordAudit(db, {
        actorId: uploaderId,
        action: 'FILE_UPLOADED',
        resourceType: 'file_upload',
        resourceId: id,
        newState: { projectId: safeProjectId, mime: rule.mime, sizeBytes: cleanBuffer.length, visibility: 'PRIVATE', metadataStripped: Boolean(rule.sanitize) },
      });
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, cleanBuffer);
      fileWritten = true;
    });
  } catch (err) {
    if (fileWritten) {
      try { fs.unlinkSync(targetPath); } catch { /* ignore cleanup error */ }
    }
    throw err;
  }
  return db.get('SELECT * FROM file_uploads WHERE id = ?', [id]);
}

export function listProjectUploads(db, projectId) {
  const safeProjectId = requireSlug(projectId, 'projectId');
  return db.all(
    `SELECT id, project_id, uploader_id, original_name, mime_type, size_bytes, sha256, visibility, scan_status, created_at
     FROM file_uploads WHERE project_id = ? ORDER BY created_at DESC LIMIT 100`,
    [safeProjectId],
  );
}

export function readValidatedUploadFile(db, { projectId, uploadId, uploadsDir }) {
  const safeProjectId = requireSlug(projectId, 'projectId');
  const upload = db.get(
    `SELECT * FROM file_uploads WHERE id = ? AND project_id = ?`,
    [uploadId, safeProjectId],
  );
  if (!upload) throw new AppError(404, 'UPLOAD_NOT_FOUND', 'Upload not found in this project.');
  const filePath = assertContainedRealPath(uploadsDir, path.resolve(uploadsDir, upload.stored_key));
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'UPLOAD_FILE_MISSING', 'Stored upload file is missing on disk.');
  }
  const buffer = fs.readFileSync(filePath);
  return { upload, buffer };
}
