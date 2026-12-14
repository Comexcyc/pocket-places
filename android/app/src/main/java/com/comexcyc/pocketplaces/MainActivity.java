package com.comexcyc.pocketplaces;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.*;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.UUID;

public class MainActivity extends Activity {
    private WebView view;
    private boolean ready;
    private final ArrayDeque<String> pending = new ArrayDeque<>();

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        view = new WebView(this);
        view.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(view);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.setWebChromeClient(new WebChromeClient());
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                if ("https".equals(request.getUrl().getScheme()) || "http".equals(request.getUrl().getScheme()))
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                return true;
            }
            @Override public void onPageFinished(WebView w, String url) {
                ready = true;
                deliver();
            }
        });
        if (saved == null) accept(getIntent());
        view.loadUrl("file:///android_asset/index.html");
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        accept(intent);
    }
    private void accept(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (value != null) {
            pending.add((title == null ? "" : title + "\n") + value);
            deliver();
        }
    }
    private void deliver() {
        while (ready && !pending.isEmpty()) {
            view.evaluateJavascript("window.receive('" + UUID.randomUUID() + "'," +
                JSONObject.quote(pending.remove()) + ")", null);
        }
    }
}
