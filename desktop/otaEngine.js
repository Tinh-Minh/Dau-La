// Transactional Delta OTA Engine for Đấu Tu Đại Lục Desktop Shell (Windows PC .exe)
// Features:
//   1. Fetches ota-manifest.json from GitHub (0 VPS cost) with fallback mirror.
//   2. Computes exact Delta against locally installed manifest in appData/ota-runtime.
//   3. Downloads ONLY changed/added files into .ota_staging/.
//   4. Verifies 100% SHA-256 checksum on every staged file before Atomic Swap.
//   5. Mandatory Rollback on ANY network error, HTTP 500, or SHA-256 mismatch:
//      wipes .ota_staging/ cleanly and preserves 100% of the previous working version.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function computeOtaDelta(localManifest, remoteManifest) {
  const localFiles = (localManifest && typeof localManifest.files === 'object' && localManifest.files) || {};
  const remoteFiles = (remoteManifest && typeof remoteManifest.files === 'object' && remoteManifest.files) || {};

  const toDownload = [];
  let unchangedCount = 0;
  let totalDownloadBytes = 0;

  for (const [relPath, meta] of Object.entries(remoteFiles)) {
    if (!meta || typeof meta.sha256 !== 'string') continue;
    const prev = localFiles[relPath];
    if (prev && prev.sha256 === meta.sha256 && Number(prev.size) === Number(meta.size)) {
      unchangedCount += 1;
    } else {
      const size = Math.max(0, Number(meta.size) || 0);
      toDownload.push({
        path: relPath,
        sha256: meta.sha256,
        size,
        reason: prev ? 'modified' : 'added',
      });
      totalDownloadBytes += size;
    }
  }

  const removedPaths = [];
  for (const relPath of Object.keys(localFiles)) {
    if (!Object.prototype.hasOwnProperty.call(remoteFiles, relPath)) {
      removedPaths.push(relPath);
    }
  }

  const sameVersion = Boolean(
    localManifest &&
    remoteManifest &&
    String(localManifest.version || '') === String(remoteManifest.version || '') &&
    String(localManifest.build || '') === String(remoteManifest.build || '')
  );

  return {
    toDownload,
    unchangedCount,
    removedPaths,
    totalDownloadBytes,
    needsUpdate: toDownload.length > 0 || removedPaths.length > 0 || !sameVersion,
  };
}

function safeResolveChild(rootDir, relPath) {
  const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) {
    throw new Error(`Đường dẫn tệp OTA không hợp lệ: ${relPath}`);
  }
  const abs = path.resolve(rootDir, normalized);
  const rootAbs = path.resolve(rootDir);
  if (!abs.startsWith(rootAbs + path.sep) && abs !== rootAbs) {
    throw new Error(`Phát hiện đường dẫn vượt thư mục OTA: ${relPath}`);
  }
  return abs;
}

function readLocalManifest(runtimeDir) {
  try {
    const p = path.join(runtimeDir, 'ota-manifest.json');
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function hasValidLocalRuntime(runtimeDir) {
  return Boolean(
    runtimeDir &&
    fs.existsSync(path.join(runtimeDir, 'game.html')) &&
    fs.existsSync(path.join(runtimeDir, 'ota-manifest.json'))
  );
}

function cleanupDirSafe(dirPath) {
  try {
    if (dirPath && fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch { /* ignore */ }
}

const DEFAULT_OTA_LOCK_STALE_MS = 120_000;

async function acquireOtaProcessLock(lockPath, {
  timeoutMs = 30_000,
  pollMs = 120,
  staleMs = DEFAULT_OTA_LOCK_STALE_MS,
  ownerId = `pid_${process.pid}`,
} = {}) {
  if (!lockPath) return { acquired: true, release: () => {} };
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const deadline = Date.now() + Math.max(500, timeoutMs);

  while (true) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        fs.writeFileSync(fd, JSON.stringify({ ownerId, pid: process.pid, ts: Date.now() }), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      let released = false;
      return {
        acquired: true,
        release() {
          if (released) return;
          released = true;
          try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
        },
      };
    } catch (err) {
      if (err && err.code !== 'EEXIST') throw err;
      // Recover stale lock left behind by a crashed App process
      try {
        const st = fs.statSync(lockPath);
        if (Date.now() - st.mtimeMs > staleMs) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        return { acquired: false, release: () => {} };
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}

/**
 * Executes a full transactional Delta OTA update with strict SHA-256 verification and atomic swap.
 * On ANY error (network drop, HTTP 500, SHA-256 mismatch), deletes stagingDir and leaves runtimeDir 100% untouched!
 */
async function runTransactionalOtaUpdate({
  remoteManifest,
  localManifest = undefined,
  runtimeDir,
  stagingDir,
  backupDir = null,
  lockPath = null,
  instanceId = null,
  shellVersion = 2,
  fetchFileBuffer,
  onProgress = null,
} = {}) {
  const resolvedLockPath = lockPath || (runtimeDir ? path.join(path.dirname(runtimeDir), '.ota.lock') : null);
  const lock = await acquireOtaProcessLock(resolvedLockPath, {
    ownerId: instanceId || `pid_${process.pid}`,
  });
  if (!lock.acquired) {
    return {
      ok: false,
      rolledBack: true,
      code: 'OTA_LOCK_TIMEOUT',
      hasPreviousVersion: hasValidLocalRuntime(runtimeDir),
      mandatory: false,
      error: 'Một cửa sổ ứng dụng khác đang hoàn tất cập nhật tài nguyên. Vui lòng thử lại sau vài giây.',
    };
  }

  try {
    const resolvedLocal = localManifest != null ? localManifest : readLocalManifest(runtimeDir);
    const suffix = instanceId ? `_${String(instanceId).replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
    const resolvedStaging = stagingDir || `${runtimeDir}.ota_staging${suffix}`;
    const resolvedBackup = backupDir || `${runtimeDir}.ota_backup${suffix}`;
    const hasPrevious = hasValidLocalRuntime(runtimeDir);

    if (!remoteManifest || typeof remoteManifest !== 'object' || !remoteManifest.files) {
      return {
        ok: false,
        rolledBack: true,
        code: 'INVALID_MANIFEST',
        hasPreviousVersion: hasPrevious,
        mandatory: false,
        error: 'Manifest cập nhật từ máy chủ không hợp lệ.',
      };
    }

    const minShell = Math.max(1, Number(remoteManifest.minShellVersion || 2));
    if (shellVersion < minShell) {
      return {
        ok: false,
        rolledBack: false,
        code: 'SHELL_UPGRADE_REQUIRED',
        minShellVersion: minShell,
        hasPreviousVersion: hasPrevious,
        mandatory: true,
        error: `Phiên bản vỏ ứng dụng hiện tại (v${shellVersion}) đã cũ, cần tải bộ cài mới (v${minShell}).`,
      };
    }

    const delta = computeOtaDelta(resolvedLocal, remoteManifest);
    if (!delta.needsUpdate && hasPrevious) {
      if (typeof onProgress === 'function') {
        onProgress({
          phase: 'up_to_date',
          version: remoteManifest.version,
          percent: 100,
          downloadedBytes: 0,
          totalBytes: 0,
          downloadedFiles: 0,
          totalFiles: 0,
          message: `Đã ở phiên bản mới nhất v${remoteManifest.version}. Đang vào game...`,
        });
      }
      return {
        ok: true,
        skipped: true,
        status: 'up_to_date',
        version: remoteManifest.version,
        downloadedCount: 0,
        activeDir: runtimeDir,
      };
    }

    if (typeof fetchFileBuffer !== 'function') {
      return {
        ok: false,
        rolledBack: true,
        code: 'NO_FETCHER',
        hasPreviousVersion: hasPrevious,
        mandatory: Boolean(remoteManifest.mandatory),
        error: 'Thiếu bộ tải tài nguyên OTA.',
      };
    }

    // Always start with a clean per-instance staging directory
    cleanupDirSafe(resolvedStaging);
    fs.mkdirSync(resolvedStaging, { recursive: true });

    const downloadSet = new Set(delta.toDownload.map((f) => f.path));
    let downloadedBytes = 0;
    let downloadedFiles = 0;

    try {
      // 1. Copy unchanged files from current working runtime into stagingDir so staged snapshot is 100% complete
      for (const [relPath, meta] of Object.entries(remoteManifest.files)) {
        if (downloadSet.has(relPath)) continue;
        const srcAbs = safeResolveChild(runtimeDir, relPath);
        const dstAbs = safeResolveChild(resolvedStaging, relPath);
        if (!fs.existsSync(srcAbs)) {
          delta.toDownload.push({ path: relPath, sha256: meta.sha256, size: Number(meta.size) || 0, reason: 'repair' });
          downloadSet.add(relPath);
          continue;
        }
        const existingBuf = fs.readFileSync(srcAbs);
        if (sha256Buffer(existingBuf) !== meta.sha256) {
          delta.toDownload.push({ path: relPath, sha256: meta.sha256, size: Number(meta.size) || 0, reason: 'repair' });
          downloadSet.add(relPath);
          continue;
        }
        fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
        fs.writeFileSync(dstAbs, existingBuf);
      }

      // 2. Delta Download changed/added files into per-instance .ota_staging/ with strict SHA-256 verification
      const finalTotalFiles = delta.toDownload.length;
      const finalTotalBytes = delta.toDownload.reduce((s, f) => s + Math.max(0, Number(f.size) || 0), 0);

      for (const item of delta.toDownload) {
        if (typeof onProgress === 'function') {
          const pct = finalTotalBytes > 0
            ? Math.min(99, Math.round((downloadedBytes / finalTotalBytes) * 100))
            : Math.min(99, Math.round((downloadedFiles / Math.max(1, finalTotalFiles)) * 100));
          onProgress({
            phase: 'downloading',
            version: remoteManifest.version,
            percent: pct,
            downloadedBytes,
            totalBytes: finalTotalBytes,
            downloadedFiles,
            totalFiles: finalTotalFiles,
            currentFile: item.path,
            message: `Đang tải tài nguyên v${remoteManifest.version} (${downloadedFiles}/${finalTotalFiles})...`,
          });
        }

        let buf;
        try {
          buf = await fetchFileBuffer(item.path, remoteManifest);
        } catch (err) {
          const httpStatus = Number(err?.status || err?.httpStatus || 0);
          const errCode = httpStatus >= 500 ? 'HTTP_ERROR' : 'NETWORK_ERROR';
          const wrapped = new Error(
            httpStatus >= 500
              ? `Máy chủ cập nhật gặp lỗi HTTP ${httpStatus} khi tải ${item.path}.`
              : `Mất kết nối mạng khi đang tải ${item.path}.`
          );
          wrapped.code = errCode;
          throw wrapped;
        }

        if (!Buffer.isBuffer(buf)) {
          buf = Buffer.from(buf || []);
        }

        const actualHash = sha256Buffer(buf);
        if (actualHash !== item.sha256) {
          const mismatchErr = new Error(`Sai mã kiểm tra SHA-256 ở tệp ${item.path} (dữ liệu bị hỏng trong quá trình tải).`);
          mismatchErr.code = 'SHA256_MISMATCH';
          mismatchErr.file = item.path;
          mismatchErr.expected = item.sha256;
          mismatchErr.actual = actualHash;
          throw mismatchErr;
        }

        const dstAbs = safeResolveChild(resolvedStaging, item.path);
        fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
        fs.writeFileSync(dstAbs, buf);

        downloadedBytes += buf.length;
        downloadedFiles += 1;
      }

      // 3. Final verification pass: verify 100% of manifest files exist & match SHA-256 inside stagingDir
      if (typeof onProgress === 'function') {
        onProgress({
          phase: 'verifying',
          version: remoteManifest.version,
          percent: 99,
          downloadedBytes,
          totalBytes: finalTotalBytes,
          downloadedFiles,
          totalFiles: finalTotalFiles,
          message: 'Đang xác thực toàn vẹn SHA-256 và áp dụng bản cập nhật...',
        });
      }
      for (const [relPath, meta] of Object.entries(remoteManifest.files)) {
        const stagedAbs = safeResolveChild(resolvedStaging, relPath);
        if (!fs.existsSync(stagedAbs)) {
          const e = new Error(`Thiếu tệp sau khi tải: ${relPath}`);
          e.code = 'SHA256_MISMATCH';
          throw e;
        }
        const actualHash = sha256Buffer(fs.readFileSync(stagedAbs));
        if (actualHash !== meta.sha256) {
          const e = new Error(`Xác thực SHA-256 thất bại tại ${relPath}`);
          e.code = 'SHA256_MISMATCH';
          throw e;
        }
      }

      // Write verified manifest inside stagingDir before atomic swap
      fs.writeFileSync(
        path.join(resolvedStaging, 'ota-manifest.json'),
        JSON.stringify(remoteManifest, null, 2) + '\n',
        'utf8'
      );

      // 4. Atomic Swap: runtimeDir -> backupDir, stagingDir -> runtimeDir, remove backupDir
      cleanupDirSafe(resolvedBackup);
      fs.mkdirSync(path.dirname(runtimeDir), { recursive: true });
      let movedOldToBackup = false;
      try {
        if (fs.existsSync(runtimeDir)) {
          fs.renameSync(runtimeDir, resolvedBackup);
          movedOldToBackup = true;
        }
        fs.renameSync(resolvedStaging, runtimeDir);
        cleanupDirSafe(resolvedBackup);
      } catch (swapErr) {
        if (movedOldToBackup && !fs.existsSync(runtimeDir) && fs.existsSync(resolvedBackup)) {
          try { fs.renameSync(resolvedBackup, runtimeDir); } catch { /* ignore */ }
        }
        swapErr.code = 'ATOMIC_SWAP_FAILED';
        throw swapErr;
      }

      if (typeof onProgress === 'function') {
        onProgress({
          phase: 'done',
          version: remoteManifest.version,
          percent: 100,
          downloadedBytes,
          totalBytes: finalTotalBytes,
          downloadedFiles,
          totalFiles: finalTotalFiles,
          message: `Cập nhật hoàn tất v${remoteManifest.version}! Đang mở game...`,
        });
      }

      return {
        ok: true,
        updated: true,
        rolledBack: false,
        version: remoteManifest.version,
        downloadedCount: downloadedFiles,
        downloadedBytes,
        activeDir: runtimeDir,
      };
    } catch (err) {
      // MANDATORY ROLLBACK: clean per-instance .ota_staging/ completely and preserve 100% of old working runtimeDir!
      cleanupDirSafe(resolvedStaging);
      return {
        ok: false,
        rolledBack: true,
        code: err?.code || 'OTA_UPDATE_FAILED',
        hasPreviousVersion: hasValidLocalRuntime(runtimeDir),
        mandatory: Boolean(remoteManifest.mandatory),
        error: String(err?.message || err || 'Cập nhật tài nguyên thất bại. Bản cũ vẫn được giữ nguyên an toàn.'),
      };
    }
  } finally {
    lock.release();
  }
}

module.exports = {
  sha256Buffer,
  computeOtaDelta,
  readLocalManifest,
  hasValidLocalRuntime,
  acquireOtaProcessLock,
  runTransactionalOtaUpdate,
};
