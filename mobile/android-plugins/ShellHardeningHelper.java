package com.dautudailuc.game;

import android.content.Intent;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * ShellHardeningHelper — Pure Remote-URL Android WebView Thin Shell (v2) for Đấu Tu Đại Lục.
 * 1. Always loads liveGameUrl (https://dau-tu-dai-luc.pages.dev/game.html) — ZERO local game fallback.
 * 2. On network/HTTP error on main frame, opens ONLY offline-error.html with a Retry button pointing
 *    directly back to liveGameUrl.
 * 3. Locks browser pinch/text zoom so only in-game camera zoom (0.10x..3.0x) works.
 * 4. Injects frozen window.__DTDL_SHELL__ = { platform: 'android', shellVersion: 2, mode: 'thin-shell' }.
 * 5. Ensures cold start revalidates HTML/JS cleanly against Cloudflare Pages headers.
 */
public final class ShellHardeningHelper {
    public static final int DEFAULT_SHELL_VERSION = 2;
    public static final String DEFAULT_LIVE_URL = "https://dau-tu-dai-luc.pages.dev/game.html";
    public static final String DEFAULT_OTA_MANIFEST_URL = "https://tinh-minh.github.io/Dau-La/ota-manifest.json";
    public static final String DEFAULT_OTA_FALLBACK_MANIFEST_URL = "https://dau-tu-dai-luc.pages.dev/ota-manifest.json";
    private static final String OTA_VIRTUAL_ORIGIN = "https://ota.dautudailuc.local";
    private static final String OTA_SPLASH_ASSET = "file:///android_asset/public/ota-splash.html";
    private static final String OFFLINE_ERROR_ASSET = "file:///android_asset/public/offline-error.html";
    private static final String PROCESS_INSTANCE_ID = "and_" + UUID.randomUUID().toString();

    private ShellHardeningHelper() {}

    public static void apply(BridgeActivity activity) {
        if (activity == null) return;
        Bridge bridge = activity.getBridge();
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;

        final ReleaseConfig cfg = loadReleaseConfig(activity);

        // 1. Lock WebView zoom & configure HTTP cache revalidation (honors no-store/must-revalidate from Cloudflare)
        WebSettings settings = webView.getSettings();
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Clear stale in-memory cache & session cookies on cold start so every App launch is 100% pristine & isolated
        webView.clearCache(false);
        try {
            CookieManager.getInstance().removeSessionCookies(null);
        } catch (Exception ignored) {}

        String ua = settings.getUserAgentString();
        if (ua != null && !ua.contains("DTDL-AndroidShell/")) {
            settings.setUserAgentString(ua + " DTDL-AndroidShell/" + cfg.shellVersion);
        }

        // 2. Enforce pure remote-URL allowlist + thin-shell identity + offline-error.html ONLY on failure
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectShellIdentity(view, cfg.shellVersion);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri != null && "ota.dautudailuc.local".equalsIgnoreCase(uri.getHost())) {
                    String rel = uri.getPath();
                    if (rel == null || rel.isEmpty() || "/".equals(rel)) rel = "/game.html";
                    if (rel.contains("..")) return null;
                    File target = new File(OtaDeltaUpdater.getCurrentRuntimeDir(activity), rel.substring(1));
                    if (target.isFile()) {
                        try {
                            return new WebResourceResponse(guessMimeType(target.getName()), "UTF-8", new FileInputStream(target));
                        } catch (Exception ignored) {}
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return true;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";

                // Allow ONLY our offline error & OTA splash screen assets locally
                if ("file".equals(scheme)) {
                    String s = uri.toString();
                    return !(s.startsWith(OFFLINE_ERROR_ASSET) || s.startsWith(OTA_SPLASH_ASSET));
                }

                if ("https".equals(scheme)) {
                    if ("ota.dautudailuc.local".equalsIgnoreCase(uri.getHost())) {
                        return false;
                    }
                    String origin = scheme + "://" + uri.getHost() + (uri.getPort() > 0 ? (":" + uri.getPort()) : "");
                    if (isAllowedOrigin(origin, cfg.allowedOrigins)) {
                        return false;
                    }
                    // External https:// links open safely in system browser
                    try {
                        Intent external = new Intent(Intent.ACTION_VIEW, uri);
                        external.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.startActivity(external);
                    } catch (Exception ignored) {}
                    return true;
                }

                // Block insecure http://, javascript:, intent:, content:, etc.
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : cfg.liveGameUrl;
                    if (!failingUrl.startsWith(OFFLINE_ERROR_ASSET)) {
                        view.loadUrl(OFFLINE_ERROR_ASSET + "?retry=" + Uri.encode(cfg.liveGameUrl));
                        return;
                    }
                }
                super.onReceivedError(view, request, error);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request != null && request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 500) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : cfg.liveGameUrl;
                    if (!failingUrl.startsWith(OFFLINE_ERROR_ASSET)) {
                        view.loadUrl(OFFLINE_ERROR_ASSET + "?retry=" + Uri.encode(cfg.liveGameUrl));
                        return;
                    }
                }
                super.onReceivedHttpError(view, request, errorResponse);
            }
        });

        // 3. Register Android OTA JS bridge & boot via ota-splash.html when OTA is enabled
        final Runnable startOtaWorker = () -> new Thread(() -> {
            OtaDeltaUpdater.UpdateResult res = OtaDeltaUpdater.runDeltaSync(
                activity,
                cfg.otaManifestUrl,
                cfg.otaFallbackManifestUrl,
                cfg.shellVersion,
                (pct, dl, tot, ver, msg) -> activity.runOnUiThread(() -> {
                    String safeVer = ver != null ? ver.replace("'", "") : "";
                    String safeMsg = msg != null ? msg.replace("'", "") : "";
                    webView.evaluateJavascript(
                        "window.__DTDL_OTA_PROGRESS__ && window.__DTDL_OTA_PROGRESS__(" + pct + "," + dl + "," + tot + ",'" + safeVer + "','" + safeMsg + "');",
                        null
                    );
                })
            );
            activity.runOnUiThread(() -> {
                if (res.ok && OtaDeltaUpdater.hasValidCurrentRuntime(activity)) {
                    webView.loadUrl(OTA_VIRTUAL_ORIGIN + "/game.html");
                } else if (res.ok) {
                    Map<String, String> freshHeaders = new HashMap<>();
                    freshHeaders.put("Cache-Control", "no-cache");
                    freshHeaders.put("Pragma", "no-cache");
                    webView.loadUrl(cfg.liveGameUrl, freshHeaders);
                } else {
                    String errSafe = (res.error != null ? res.error : "Tải cập nhật thất bại.").replace("'", "");
                    boolean canContinueOld = res.hasPreviousVersion && !res.mandatory;
                    webView.evaluateJavascript(
                        "window.__DTDL_OTA_ERROR__ && window.__DTDL_OTA_ERROR__('" + errSafe + "'," + (canContinueOld ? "true" : "false") + ");",
                        null
                    );
                }
            });
        }).start();

        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void retrySync() {
                startOtaWorker.run();
            }

            @JavascriptInterface
            public void launchCurrent() {
                activity.runOnUiThread(() -> {
                    if (OtaDeltaUpdater.hasValidCurrentRuntime(activity)) {
                        webView.loadUrl(OTA_VIRTUAL_ORIGIN + "/game.html");
                    } else {
                        webView.loadUrl(cfg.liveGameUrl);
                    }
                });
            }
        }, "DtdlAndroidOta");

        if (cfg.otaEnabled) {
            webView.loadUrl(OTA_SPLASH_ASSET);
            startOtaWorker.run();
        } else {
            Map<String, String> freshHeaders = new HashMap<>();
            freshHeaders.put("Cache-Control", "no-cache");
            freshHeaders.put("Pragma", "no-cache");
            webView.loadUrl(cfg.liveGameUrl, freshHeaders);
        }
        injectShellIdentity(webView, cfg.shellVersion);
    }

    private static String guessMimeType(String name) {
        String low = name.toLowerCase();
        if (low.endsWith(".html")) return "text/html";
        if (low.endsWith(".js") || low.endsWith(".mjs")) return "application/javascript";
        if (low.endsWith(".css")) return "text/css";
        if (low.endsWith(".json")) return "application/json";
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
        if (low.endsWith(".webp")) return "image/webp";
        if (low.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    private static void injectShellIdentity(WebView view, int shellVersion) {
        String safeInst = PROCESS_INSTANCE_ID.replace("'", "");
        String js = "(function(){"
            + "if(!window.__DTDL_SHELL__){"
            + "Object.defineProperty(window,'__DTDL_SHELL__',{"
            + "value:Object.freeze({platform:'android',shellVersion:" + shellVersion + ",mode:'thin-shell',instanceId:'" + safeInst + "',isolatedApp:true,appOnlyEnforced:true}),"
            + "writable:false,configurable:false});"
            + "}"
            + "})();";
        view.evaluateJavascript(js, null);
    }

    private static boolean isAllowedOrigin(String origin, List<String> allowed) {
        if (origin == null) return false;
        String low = origin.toLowerCase();
        for (String a : allowed) {
            if (a != null && low.equals(a.toLowerCase())) return true;
        }
        return false;
    }

    private static ReleaseConfig loadReleaseConfig(BridgeActivity activity) {
        ReleaseConfig cfg = new ReleaseConfig();
        try (InputStream in = activity.getAssets().open("public/config/live-release.json")) {
            byte[] data = new byte[in.available()];
            int read = in.read(data);
            if (read > 0) {
                JSONObject json = new JSONObject(new String(data, 0, read, StandardCharsets.UTF_8));
                String url = json.optString("liveGameUrl", "").trim();
                if (url.startsWith("https://")) cfg.liveGameUrl = url;
                cfg.shellVersion = Math.max(DEFAULT_SHELL_VERSION, json.optInt("shellVersion", DEFAULT_SHELL_VERSION));
                JSONArray arr = json.optJSONArray("allowedOrigins");
                if (arr != null && arr.length() > 0) {
                    cfg.allowedOrigins.clear();
                    for (int i = 0; i < arr.length(); i++) {
                        String o = arr.optString(i, "").trim();
                        if (o.startsWith("https://")) cfg.allowedOrigins.add(o);
                    }
                }
            }
        } catch (Exception ignored) {
            // Safe remote-only defaults already set
        }
        try (InputStream in = activity.getAssets().open("public/config/ota-config.json")) {
            byte[] data = new byte[in.available()];
            int read = in.read(data);
            if (read > 0) {
                JSONObject ota = new JSONObject(new String(data, 0, read, StandardCharsets.UTF_8));
                cfg.otaEnabled = ota.optBoolean("otaEnabled", true);
                String mUrl = ota.optString("manifestUrl", "").trim();
                String fbUrl = ota.optString("fallbackManifestUrl", "").trim();
                if (mUrl.startsWith("https://")) cfg.otaManifestUrl = mUrl;
                if (fbUrl.startsWith("https://")) cfg.otaFallbackManifestUrl = fbUrl;
            }
        } catch (Exception ignored) {}
        return cfg;
    }

    private static final class ReleaseConfig {
        String liveGameUrl = DEFAULT_LIVE_URL;
        boolean otaEnabled = true;
        String otaManifestUrl = DEFAULT_OTA_MANIFEST_URL;
        String otaFallbackManifestUrl = DEFAULT_OTA_FALLBACK_MANIFEST_URL;
        int shellVersion = DEFAULT_SHELL_VERSION;
        final List<String> allowedOrigins = new ArrayList<>();
        ReleaseConfig() {
            allowedOrigins.add("https://dau-tu-dai-luc.pages.dev");
            allowedOrigins.add("https://tinh-minh.github.io");
            allowedOrigins.add("https://challenges.cloudflare.com");
        }
    }
}
