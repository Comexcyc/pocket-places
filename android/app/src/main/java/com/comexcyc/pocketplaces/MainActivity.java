package com.comexcyc.pocketplaces;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.net.Uri;
import android.webkit.*;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.UUID;

public class MainActivity extends Activity {
    private WebView view;
    private ValueCallback<Uri[]> chooser;
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != 42 || chooser == null) return;
        Uri[] files = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[]{data.getData()};
        }
        chooser.onReceiveValue(files);
        chooser = null;
    }
    private boolean ready;
    private boolean bridgeReady;
    private final ArrayDeque<String> pending = new ArrayDeque<>();

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        final int paper = 0xFFF5EBD8;
        view = new WebView(this);
        view.setBackgroundColor(paper);
        view.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        view.setHorizontalScrollBarEnabled(false);
        view.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(view);
        getWindow().getDecorView().setBackgroundColor(paper);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        view.addJavascriptInterface(new Object() {
            @JavascriptInterface public String language() {
                return getResources().getConfiguration().getLocales().get(0).toLanguageTag();
            }
        }, "DeviceLocale");
        view.addJavascriptInterface(new Object() {
            @JavascriptInterface public void lookup(String id, String text, String url) {
                final String lang = getResources().getConfiguration().getLocales().get(0).toLanguageTag();
                final String resolveId = id == null ? "" : id;
                new Thread(() -> {
                    String json = "{}";
                    try {
                        json = PlaceResolver.lookup(text, url, lang);
                    } catch (Throwable ignored) {
                        json = "{}";
                    }
                    final String payload = json == null || json.isEmpty() ? "{}" : json;
                    runOnUiThread(() -> {
                        if (view == null) return;
                        view.evaluateJavascript(
                            "window.placeResolveDone(" + JSONObject.quote(resolveId) + "," + payload + ",null)", null);
                    });
                }, "place-resolve").start();
            }
            @JavascriptInterface public void reviews(String id, String dataId, String name, String area, String locale) {
                final String lang = (locale == null || locale.isBlank())
                    ? getResources().getConfiguration().getLocales().get(0).toLanguageTag()
                    : locale;
                final String resolveId = id == null ? "" : id;
                new Thread(() -> {
                    String json = "{\"reviews\":[],\"tripadvisor\":[],\"yelp\":[],\"dataId\":\"\"}";
                    try {
                        json = PlaceResolver.onlineReviews(dataId, name, area, lang);
                    } catch (Throwable ignored) {}
                    final String payload = json == null || json.isEmpty()
                        ? "{\"reviews\":[],\"tripadvisor\":[],\"yelp\":[],\"dataId\":\"\"}" : json;
                    runOnUiThread(() -> {
                        if (view == null) return;
                        view.evaluateJavascript(
                            "window.placeResolveDone(" + JSONObject.quote(resolveId) + "," + payload + ",null)", null);
                    });
                }, "place-reviews").start();
            }
            @JavascriptInterface public void geocode(String id, String name, String area, String locale) {
                final String lang = (locale == null || locale.isBlank())
                    ? getResources().getConfiguration().getLocales().get(0).toLanguageTag()
                    : locale;
                final String resolveId = id == null ? "" : id;
                new Thread(() -> {
                    String json = "{\"coords\":\"\"}";
                    try {
                        json = PlaceResolver.geocode(name, area, lang);
                    } catch (Throwable ignored) {}
                    final String payload = json == null || json.isEmpty() ? "{\"coords\":\"\"}" : json;
                    runOnUiThread(() -> {
                        if (view == null) return;
                        view.evaluateJavascript(
                            "window.placeResolveDone(" + JSONObject.quote(resolveId) + "," + payload + ",null)", null);
                    });
                }, "place-geocode").start();
            }
        }, "PlaceResolveBridge");
        view.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(pick, 42);
                return true;
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                if ("https".equals(scheme) || "http".equals(scheme)) {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                    return true;
                }
                // Allow file/asset navigations so the shell can load; block the rest.
                return !"file".equals(scheme);
            }
            @Override public void onPageFinished(WebView w, String url) {
                if (bridgeReady) {
                    ready = true;
                    deliver();
                    return;
                }
                final boolean hasSerp = BuildConfig.SERPAPI_KEY != null
                    && !BuildConfig.SERPAPI_KEY.trim().isEmpty()
                    && !BuildConfig.SERPAPI_KEY.contains("paste-your");
                final boolean hasReviews = PlaceResolver.hasReviewsBackend();
                final String searchMeta = hasSerp ? "serpapi"
                    : (BuildConfig.PLACE_API_BASE == null ? "" : BuildConfig.PLACE_API_BASE.trim()
                        .replaceAll("/+$", ""));
                final String searchMetaJs = JSONObject.quote(searchMeta);
                w.evaluateJavascript(
                    "if(document.head&&!document.querySelector('meta[name=place-resolve]')){" +
                    "var m=document.createElement('meta');m.name='place-resolve';m.content='native';document.head.appendChild(m);}" +
                    (hasReviews && !searchMeta.isEmpty()
                        ? "if(document.head&&!document.querySelector('meta[name=place-search]')){" +
                          "var s=document.createElement('meta');s.name='place-search';s.content=" + searchMetaJs + ";document.head.appendChild(s);}"
                        : "") +
                    "window.__placeResolvePending=window.__placeResolvePending||{};" +
                    "window.placeResolveDone=function(id,result,error){var p=window.__placeResolvePending[id];if(!p)return;" +
                    "delete window.__placeResolvePending[id];clearTimeout(p.timer);" +
                    "if(error)p.reject(new Error(error));else p.resolve(result||{});};" +
                    "window.PlaceResolve={lookup:function(text,url){return new Promise(function(resolve,reject){" +
                    "var id=Math.random().toString(36).slice(2);" +
                    "var timer=setTimeout(function(){var p=window.__placeResolvePending[id];if(!p)return;" +
                    "delete window.__placeResolvePending[id];p.reject(new Error('timeout'));},14000);" +
                    "window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};" +
                    "try{PlaceResolveBridge.lookup(id,String(text||''),String(url||''));}" +
                    "catch(err){delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);}" +
                    "});}};" +
                    (hasReviews
                        ? "window.PlaceReviews={lookup:function(opts){opts=opts||{};return new Promise(function(resolve,reject){" +
                          "var id=Math.random().toString(36).slice(2);" +
                          "var timer=setTimeout(function(){var p=window.__placeResolvePending[id];if(!p)return;" +
                          "delete window.__placeResolvePending[id];p.reject(new Error('timeout'));},16000);" +
                          "window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};" +
                          "try{PlaceResolveBridge.reviews(id,String(opts.dataId||''),String(opts.name||''),String(opts.area||''),String(opts.locale||''));}" +
                          "catch(err){delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);}" +
                          "});}};"
                        : "") +
                    "window.PlaceGeocode={lookup:function(opts){opts=opts||{};return new Promise(function(resolve,reject){" +
                    "var id=Math.random().toString(36).slice(2);" +
                    "var timer=setTimeout(function(){var p=window.__placeResolvePending[id];if(!p)return;" +
                    "delete window.__placeResolvePending[id];p.reject(new Error('timeout'));},8000);" +
                    "window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};" +
                    "try{PlaceResolveBridge.geocode(id,String(opts.name||''),String(opts.area||''),String(opts.locale||''));}" +
                    "catch(err){delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);}" +
                    "});}};",
                    value -> {
                        bridgeReady = true;
                        ready = true;
                        deliver();
                    });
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
