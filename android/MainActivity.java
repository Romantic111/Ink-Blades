package com.inkblades.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private WebView webView;
    private Uri site;
    private ValueCallback<Uri[]> fileSelection;
    private AlertDialog connectionError;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                getAssets().open("site.json"), StandardCharsets.UTF_8))) {
            StringBuilder json = new StringBuilder();
            for (String line; (line = reader.readLine()) != null;) json.append(line);
            site = Uri.parse(new JSONObject(json.toString()).getString("url"));
            if (!"https".equals(site.getScheme()) || site.getHost() == null
                    || site.getUserInfo() != null) {
                throw new IllegalArgumentException("HTTPS site required");
            }
        } catch (Exception error) {
            new AlertDialog.Builder(this).setMessage("无法读取网站地址。")
                    .setPositiveButton("关闭", (dialog, button) -> finish()).show();
            return;
        }

        FrameLayout root = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets safe = windowInsets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || isSite(url)) return false;
                if ("https".equals(url.getScheme()) && request.hasGesture()) openBrowser(url);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && (connectionError == null || !connectionError.isShowing())) {
                    connectionError = new AlertDialog.Builder(MainActivity.this)
                            .setMessage("暂时无法连接 Ink & Blades，请检查网络后重试。")
                            .setPositiveButton("重试", (dialog, button) -> view.loadUrl(site.toString()))
                            .setNegativeButton("关闭", (dialog, button) -> finish()).show();
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams options) {
                if (fileSelection != null) fileSelection.onReceiveValue(null);
                fileSelection = callback;
                try {
                    startActivityForResult(options.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException error) {
                    fileSelection.onReceiveValue(null);
                    fileSelection = null;
                }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        if (state == null || webView.restoreState(state) == null) webView.loadUrl(site.toString());
    }

    private boolean isSite(Uri url) {
        return "https".equals(url.getScheme()) && site.getHost().equalsIgnoreCase(url.getHost())
                && normalizedPort(site) == normalizedPort(url) && url.getUserInfo() == null;
    }

    private static int normalizedPort(Uri url) {
        return url.getPort() == -1 ? 443 : url.getPort();
    }

    private void openBrowser(Uri url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException error) {
            Toast.makeText(this, "找不到可打开链接的浏览器。", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE && fileSelection != null) {
            fileSelection.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileSelection = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (webView != null) webView.saveState(state);
    }

    private void goBack() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else finish();
    }

    @Override
    public void onBackPressed() {
        goBack();
    }
}
