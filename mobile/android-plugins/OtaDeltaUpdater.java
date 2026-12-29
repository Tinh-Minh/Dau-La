package com.dautudailuc.game;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;

/**
 * OtaDeltaUpdater — Transactional GitHub In-App Delta OTA Engine for Android (.apk).
 * - Fetches ota-manifest.json from GitHub Pages (0 VPS cost) with Cloudflare fallback.
 * - Compares against local manifest in context.getFilesDir()/ota/current/ota-manifest.json.
 * - Downloads ONLY added/modified files into context.getFilesDir()/ota/.ota_staging/.
 * - Verifies 100% SHA-256 checksums before Atomic Swap into current/.
 * - Mandatory Rollback: on ANY network error, HTTP 5xx, or SHA-256 mismatch, deletes .ota_staging/
 *   and preserves 100% of the previous working version inside current/.
 */
public final class OtaDeltaUpdater {
    public interface ProgressListener {
        void onProgress(int percent, long downloadedBytes, long totalBytes, String version, String message);
    }

    public static final class UpdateResult {
        public final boolean ok;
        public final boolean skipped;
        public final boolean rolledBack;
        public final boolean hasPreviousVersion;
        public final boolean mandatory;
        public final String version;
        public final String error;

        UpdateResult(boolean ok, boolean skipped, boolean rolledBack, boolean hasPreviousVersion, boolean mandatory, String version, String error) {
            this.ok = ok;
            this.skipped = skipped;
            this.rolledBack = rolledBack;
            this.hasPreviousVersion = hasPreviousVersion;
            this.mandatory = mandatory;
            this.version = version;
            this.error = error;
        }
    }

    private static final int CONNECT_TIMEOUT_MS = 10000;
    private static final int READ_TIMEOUT_MS = 20000;
    private static final Object OTA_SYNC_LOCK = new Object();

    private OtaDeltaUpdater() {}

    public static File getOtaRoot(Context context) {
        return new File(context.getFilesDir(), "ota");
    }

    public static File getCurrentRuntimeDir(Context context) {
        return new File(getOtaRoot(context), "current");
    }

    public static boolean hasValidCurrentRuntime(Context context) {
        File cur = getCurrentRuntimeDir(context);
        return new File(cur, "game.html").isFile() && new File(cur, "ota-manifest.json").isFile();
    }

    public static UpdateResult runDeltaSync(
        Context context,
        String manifestUrl,
        String fallbackManifestUrl,
        int shellVersion,
        ProgressListener listener
    ) {
      synchronized (OTA_SYNC_LOCK) {
        String runToken = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        File otaRoot = getOtaRoot(context);
        File currentDir = getCurrentRuntimeDir(context);
        File stagingDir = new File(otaRoot, ".ota_staging_" + runToken);
        File backupDir = new File(otaRoot, ".ota_backup_" + runToken);
        boolean hasPrev = hasValidCurrentRuntime(context);

        try {
            emit(listener, 5, 0, 0, "", "Đang kiểm tra bản cập nhật từ GitHub...");
            String manifestJsonStr = fetchTextWithFallback(manifestUrl, fallbackManifestUrl);
            JSONObject remote = new JSONObject(manifestJsonStr);
            String remoteVer = remote.optString("version", "");
            int minShell = Math.max(1, remote.optInt("minShellVersion", 2));
            boolean mandatory = remote.optBoolean("mandatory", false);
            JSONObject remoteFiles = remote.optJSONObject("files");
            if (remoteFiles == null) {
                return new UpdateResult(false, false, true, hasPrev, mandatory, remoteVer, "Manifest cập nhật không hợp lệ.");
            }
            if (shellVersion < minShell) {
                return new UpdateResult(false, false, false, hasPrev, true, remoteVer, "Cần nâng cấp bộ cài APK mới (v" + minShell + ").");
            }

            JSONObject local = readLocalManifest(currentDir);
            JSONObject localFiles = local != null ? local.optJSONObject("files") : null;

            List<String> toDownload = new ArrayList<>();
            long totalDownloadBytes = 0L;
            Iterator<String> keys = remoteFiles.keys();
            while (keys.hasNext()) {
                String rel = keys.next();
                JSONObject rMeta = remoteFiles.optJSONObject(rel);
                if (rMeta == null) continue;
                String rHash = rMeta.optString("sha256", "");
                long rSize = Math.max(0L, rMeta.optLong("size", 0L));
                JSONObject lMeta = localFiles != null ? localFiles.optJSONObject(rel) : null;
                boolean unchanged = lMeta != null
                    && rHash.equals(lMeta.optString("sha256", ""))
                    && rSize == lMeta.optLong("size", -1L)
                    && new File(currentDir, rel).isFile();
                if (!unchanged) {
                    toDownload.add(rel);
                    totalDownloadBytes += rSize;
                }
            }

            boolean sameVer = local != null
                && remoteVer.equals(local.optString("version", ""))
                && remote.optString("build", "").equals(local.optString("build", ""));
            if (hasPrev && toDownload.isEmpty() && sameVer) {
                emit(listener, 100, 0, 0, remoteVer, "Đã ở phiên bản mới nhất v" + remoteVer + ".");
                return new UpdateResult(true, true, false, true, false, remoteVer, null);
            }

            deleteRecursive(stagingDir);
            if (!stagingDir.mkdirs() && !stagingDir.isDirectory()) {
                throw new IllegalStateException("Không thể tạo thư mục tạm .ota_staging.");
            }

            // 1. Copy unchanged verified files into stagingDir
            Iterator<String> allKeys = remoteFiles.keys();
            while (allKeys.hasNext()) {
                String rel = allKeys.next();
                if (toDownload.contains(rel)) continue;
                File src = resolveSafeChild(currentDir, rel);
                File dst = resolveSafeChild(stagingDir, rel);
                byte[] existing = readAllBytes(src);
                String expectedHash = remoteFiles.getJSONObject(rel).getString("sha256");
                if (!expectedHash.equalsIgnoreCase(sha256Hex(existing))) {
                    toDownload.add(rel);
                    continue;
                }
                writeBytes(dst, existing);
            }

            // 2. Delta Download changed/new files into .ota_staging/ and verify SHA-256 per file
            String primaryBase = remote.optString("baseUrl", "https://tinh-minh.github.io/Dau-La/");
            String fallbackBase = remote.optString("fallbackBaseUrl", "https://dau-tu-dai-luc.pages.dev/");
            long downloadedBytes = 0L;
            int doneCount = 0;
            for (String rel : toDownload) {
                int pct = totalDownloadBytes > 0
                    ? (int) Math.min(98L, (downloadedBytes * 100L) / totalDownloadBytes)
                    : (int) Math.min(98L, (doneCount * 100L) / Math.max(1, toDownload.size()));
                emit(listener, pct, downloadedBytes, totalDownloadBytes, remoteVer,
                    "Đang tải tài nguyên v" + remoteVer + " (" + doneCount + "/" + toDownload.size() + ")...");

                byte[] data = fetchBytesWithFallback(joinBase(primaryBase, rel), joinBase(fallbackBase, rel));
                String expectedHash = remoteFiles.getJSONObject(rel).getString("sha256");
                String actualHash = sha256Hex(data);
                if (!expectedHash.equalsIgnoreCase(actualHash)) {
                    throw new SecurityException("Sai mã kiểm tra SHA-256 ở tệp " + rel);
                }
                writeBytes(resolveSafeChild(stagingDir, rel), data);
                downloadedBytes += data.length;
                doneCount++;
            }

            // 3. Persist verified manifest inside stagingDir before Atomic Swap
            writeBytes(new File(stagingDir, "ota-manifest.json"), manifestJsonStr.getBytes(StandardCharsets.UTF_8));
            emit(listener, 99, downloadedBytes, totalDownloadBytes, remoteVer, "Đang hoàn tất hoán đổi nguyên tử...");

            // 4. Atomic Swap: current -> .ota_backup, .ota_staging -> current, delete .ota_backup
            deleteRecursive(backupDir);
            boolean movedOld = false;
            if (currentDir.exists()) {
                if (!currentDir.renameTo(backupDir)) {
                    throw new IllegalStateException("Không thể sao lưu bản cũ trước khi hoán đổi.");
                }
                movedOld = true;
            }
            if (!stagingDir.renameTo(currentDir)) {
                if (movedOld && !currentDir.exists() && backupDir.exists()) {
                    // Rollback old runtime immediately
                    backupDir.renameTo(currentDir);
                }
                throw new IllegalStateException("Hoán đổi thư mục cập nhật thất bại.");
            }
            deleteRecursive(backupDir);

            emit(listener, 100, downloadedBytes, totalDownloadBytes, remoteVer, "Cập nhật hoàn tất v" + remoteVer + "!");
            return new UpdateResult(true, false, false, true, false, remoteVer, null);
        } catch (Exception ex) {
            // Mandatory rollback: remove .ota_staging/ and keep previous working currentDir untouched!
            deleteRecursive(stagingDir);
            return new UpdateResult(
                false,
                false,
                true,
                hasValidCurrentRuntime(context),
                false,
                "",
                "Cập nhật thất bại: " + ex.getMessage() + " (Bản cũ vẫn được giữ nguyên an toàn)."
            );
        }
      }
    }

    private static void emit(ProgressListener l, int pct, long dl, long tot, String ver, String msg) {
        if (l != null) l.onProgress(pct, dl, tot, ver, msg);
    }

    private static JSONObject readLocalManifest(File currentDir) {
        try {
            File f = new File(currentDir, "ota-manifest.json");
            if (!f.isFile()) return null;
            return new JSONObject(new String(readAllBytes(f), StandardCharsets.UTF_8));
        } catch (Exception ignored) {
            return null;
        }
    }

    private static File resolveSafeChild(File root, String rel) {
        if (rel == null || rel.contains("..") || rel.contains("\0")) {
            throw new SecurityException("Đường dẫn OTA không hợp lệ: " + rel);
        }
        String clean = rel.replace('\\', '/');
        while (clean.startsWith("/")) clean = clean.substring(1);
        return new File(root, clean);
    }

    private static String joinBase(String base, String rel) {
        String b = base.endsWith("/") ? base : (base + "/");
        String r = rel.startsWith("/") ? rel.substring(1) : rel;
        return b + r;
    }

    private static String fetchTextWithFallback(String primary, String fallback) throws Exception {
        byte[] data = fetchBytesWithFallback(primary + "?t=" + System.currentTimeMillis(),
            fallback != null ? (fallback + "?t=" + System.currentTimeMillis()) : null);
        return new String(data, StandardCharsets.UTF_8);
    }

    private static byte[] fetchBytesWithFallback(String primaryUrl, String fallbackUrl) throws Exception {
        Exception last = null;
        String[] urls = new String[] { primaryUrl, fallbackUrl };
        for (String u : urls) {
            if (u == null || !u.startsWith("https://")) continue;
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(u).openConnection();
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setUseCaches(false);
                conn.setRequestProperty("Cache-Control", "no-cache");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new IllegalStateException("HTTP " + code);
                }
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                    return out.toByteArray();
                }
            } catch (Exception ex) {
                last = ex;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        throw last != null ? last : new IllegalStateException("Không thể tải tệp OTA.");
    }

    private static byte[] readAllBytes(File file) throws Exception {
        try (FileInputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static void writeBytes(File dst, byte[] data) throws Exception {
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileOutputStream out = new FileOutputStream(dst)) {
            out.write(data);
        }
    }

    private static String sha256Hex(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(data);
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        target.delete();
    }
}

