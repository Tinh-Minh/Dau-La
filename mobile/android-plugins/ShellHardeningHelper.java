package com.dautudailuc.game;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * ShellHardeningHelper — Android APK WebView Hardening for Đấu Tu Đại Lục
 * 1. Disables browser-level pinch/text zoom so only in-game camera zoom (0.10x..3.0x) works.
 * 2. Injects frozen window.__DTDL_SHELL__ = { platform: 'android', shellVersion } for 2-tier OTA.
 * 3. Restricts in-WebView navigation strictly to allowedOrigins from config/live-release.json;
 *    external https:// URLs open safely in the system browser.
 * 4. Shows friendly cream-gold offline error screen with Retry button if remote Live URL fails
 *    and fallbackLocal is disabled.
 */
public final class ShellHardeningHelper {
    public static final int DEFAULT_SHELL_VERSION = 1;

    private ShellHardeningHelper() {}

    public static void apply(BridgeActivity activity) {
        if (activity == null) return;
        Bridge bridge = activity.getBridge();
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;

        final ReleaseConfig cfg = loadReleaseConfig(activity);

        // 1. Lock down WebView zoom controls so pinch-zoom never breaks the HUD/canvas frame
        WebSettings settings = webView.getSettings();
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setAllowFileAccess(true);
        settings.setDomStorageEnabled(true);

        String ua = settings.getUserAgentString();
        if (ua != null && !ua.contains("DTDL-AndroidShell/")) {
            settings.setUserAgentString(ua + " DTDL-AndroidShell/" + cfg.shellVersion);
        }

        // 2. Enforce origin allowlist + shell identity injection + offline retry fallback
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectShellIdentity(view, cfg.shellVersion);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return true;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";

                // Allow Capacitor local bridge / file bundle
                if ("capacitor".equals(scheme) || "file".equals(scheme)) {
                    return super.shouldOverrideUrlLoading(view, request);
                }

                // Allow only explicitly configured game origins inside WebView
                if ("https".equals(scheme) || "http".equals(scheme)) {
                    String origin = scheme + "://" + uri.getHost() + (uri.getPort() > 0 ? (":" + uri.getPort()) : "");
                    if (isAllowedOrigin(origin, cfg.allowedOrigins) || "localhost".equalsIgnoreCase(uri.getHost())) {
                        return super.shouldOverrideUrlLoading(view, request);
                    }
                    // External https:// links open safely in system browser
                    if ("https".equals(scheme)) {
                        try {
                            Intent external = new Intent(Intent.ACTION_VIEW, uri);
                            external.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            activity.startActivity(external);
                        } catch (Exception ignored) {}
                    }
                    return true;
                }

                // Block unknown/unsafe schemes (javascript:, intent:, content:, etc.)
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (failingUrl.startsWith("http://") || failingUrl.startsWith("https://")) {
                        if (cfg.fallbackLocal) {
                            view.loadUrl("https://localhost/index.html");
                        } else {
                            view.loadUrl("file:///android_asset/public/offline-error.html?retry=" + Uri.encode(failingUrl));
                        }
                        return;
                    }
                }
                super.onReceivedError(view, request, error);
            }
        });

        // Inject immediately in case initial page already committed
        injectShellIdentity(webView, cfg.shellVersion);
    }

    private static void injectShellIdentity(WebView view, int shellVersion) {
        String js = "(function(){"
            + "if(!window.__DTDL_SHELL__){"
            + "Object.defineProperty(window,'__DTDL_SHELL__',{"
            + "value:Object.freeze({platform:'android',shellVersion:" + shellVersion + ",supportsNativeApkUpdate:true}),"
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
                cfg.liveGameUrl = json.optString("liveGameUrl", cfg.liveGameUrl);
                cfg.fallbackLocal = json.optBoolean("fallbackLocal", true);
                cfg.shellVersion = Math.max(1, json.optInt("shellVersion", DEFAULT_SHELL_VERSION));
                JSONArray arr = json.optJSONArray("allowedOrigins");
                if (arr != null) {
                    cfg.allowedOrigins.clear();
                    for (int i = 0; i < arr.length(); i++) {
                        String o = arr.optString(i, "").trim();
                        if (!o.isEmpty()) cfg.allowedOrigins.add(o);
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to safe defaults
        }
        return cfg;
    }

    private static final class ReleaseConfig {
        String liveGameUrl = "https://tinh-minh.github.io/Dau-La/game.html";
        boolean fallbackLocal = true;
        int shellVersion = DEFAULT_SHELL_VERSION;
        final List<String> allowedOrigins = new ArrayList<>();
        ReleaseConfig() {
            allowedOrigins.add("https://tinh-minh.github.io");
            allowedOrigins.add("https://dau-tu-dai-luc.pages.dev");
        }
    }
}
