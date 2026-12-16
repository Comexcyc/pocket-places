package com.comexcyc.pocketplaces;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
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
    private static final int REQUEST_NEARBY = 74;
    private int nearbyId;
    private LocationListener locationListener;
    private final Runnable locationTimeout = () -> finishPosition(null, "unavailable");

    private boolean canLocate() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void locate(int id) {
        if (isDestroyed() || !"file:///android_asset/index.html".equals(view.getUrl())) return;
        stopLocation();
        nearbyId = id;
        if (canLocate()) {
            requestPosition();
        } else {
            requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION}, REQUEST_NEARBY);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code != REQUEST_NEARBY || nearbyId == 0) return;
        if (canLocate()) requestPosition();
        else finishPosition(null, "denied");
    }

    @SuppressWarnings("deprecation")
    private void requestPosition() {
        LocationManager manager = getSystemService(LocationManager.class);
        locationListener = new LocationListener() {
            @Override public void onLocationChanged(Location fix) {
                if (locationListener == this) finishPosition(fix, "");
            }
            @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
            @Override public void onProviderDisabled(String provider) {}
            @Override public void onProviderEnabled(String provider) {}
        };
        try {
            boolean fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            String provider = manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
                ? LocationManager.NETWORK_PROVIDER : fine && manager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                ? LocationManager.GPS_PROVIDER : null;
            if (provider == null) { finishPosition(null, "unavailable"); return; }
            manager.requestSingleUpdate(provider, locationListener, getMainLooper());
            view.postDelayed(locationTimeout, 16000);
        } catch (SecurityException | IllegalArgumentException e) {
            finishPosition(null, "unavailable");
        }
    }

    private void stopLocation() {
        view.removeCallbacks(locationTimeout);
        if (locationListener != null) {
            getSystemService(LocationManager.class).removeUpdates(locationListener);
            locationListener = null;
        }
        nearbyId = 0;
    }

    private void finishPosition(Location fix, String error) {
        int id = nearbyId;
        stopLocation();
        if (id == 0 || isDestroyed() || !"file:///android_asset/index.html".equals(view.getUrl())) return;
        String values = fix == null ? "null,null,null" :
            fix.getLatitude() + "," + fix.getLongitude() + "," + fix.getAccuracy();
        view.evaluateJavascript("window.nearbyResult(" + id + "," + values + "," + JSONObject.quote(error) + ")", null);
    }

    @Override protected void onDestroy() {
        stopLocation();
        super.onDestroy();
    }

    private boolean ready;
    private boolean bridgeReady;
    private final ArrayDeque<String> pending = new ArrayDeque<>();

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        final int paper = 0xFFF9F6EE;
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
            @JavascriptInterface public void locate(int id) {
                runOnUiThread(() -> MainActivity.this.locate(id));
            }
        }, "NearbyLocation");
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
            @JavascriptInterface public void reviews(String id, String source, String dataId, String name, String area, String locale) {
                final String lang = (locale == null || locale.trim().isEmpty())
                    ? getResources().getConfiguration().getLocales().get(0).toLanguageTag()
                    : locale;
                final String resolveId = id == null ? "" : id;
                new Thread(() -> {
                    String json = "{\"reviews\":[],\"tripadvisor\":[],\"yelp\":[],\"dataId\":\"\"}";
                    try {
                        json = PlaceResolver.onlineReviews(source, dataId, name, area, lang);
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
                final String lang = (locale == null || locale.trim().isEmpty())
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
                w.evaluateJavascript(
                    "if(document.head&&!document.querySelector('meta[name=place-resolve]')){" +
                    "var m=document.createElement('meta');m.name='place-resolve';m.content='native';document.head.appendChild(m);}" +
                    (hasSerp
                        ? "if(document.head&&!document.querySelector('meta[name=place-search]')){" +
                          "var s=document.createElement('meta');s.name='place-search';s.content='serpapi';document.head.appendChild(s);}"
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
                    "window.reviewsEnabled=" + hasSerp + ";window.PlaceReviews={lookup:function(opts){opts=opts||{};return new Promise(function(resolve,reject){" +
                    "var id=Math.random().toString(36).slice(2);" +
                    "var timer=setTimeout(function(){var p=window.__placeResolvePending[id];if(!p)return;" +
                    "delete window.__placeResolvePending[id];p.reject(new Error('timeout'));},16000);" +
                    "window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};" +
                    "try{PlaceResolveBridge.reviews(id,String(opts.source||'maps'),String(opts.dataId||''),String(opts.name||''),String(opts.area||''),String(opts.locale||''));}" +
                    "catch(err){delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);}" +
                    "});}};" +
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
                        view.evaluateJavascript("render()", null);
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
    private final ArrayDeque<String> notes = new ArrayDeque<>();
    private void queueNote(String text) {
        if (isDestroyed()) return;
        notes.add(text.substring(0, Math.min(12000, text.length())));
        deliver();
    }
    private void readScreenshot(Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme())) { queueNote(""); return; }
        new Thread(() -> {
            try {
                InputImage image = InputImage.fromFilePath(this, uri);
                TextRecognizer client = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
                client.process(image).addOnCompleteListener(task -> {
                    client.close();
                    queueNote(task.isSuccessful() ? task.getResult().getText() : "");
                });
            } catch (Exception e) {
                runOnUiThread(() -> queueNote(""));
            }
        }, "screenshot-text").start();
    }
    private void accept(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        if (intent.getType() != null && intent.getType().startsWith("image/")) {
            Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            readScreenshot(stream instanceof Uri ? (Uri) stream : null);
            return;
        }
        CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (value != null) {
            pending.add((title == null ? "" : title + "\n") + value);
            deliver();
        }
    }
    private void deliver() {
        while (ready && !notes.isEmpty()) {
            view.evaluateJavascript("window.receive('" + UUID.randomUUID() + "'," +
                JSONObject.quote(notes.remove()) + ",true)", null);
        }
        while (ready && !pending.isEmpty()) {
            view.evaluateJavascript("window.receive('" + UUID.randomUUID() + "'," +
                JSONObject.quote(pending.remove()) + ")", null);
        }
    }
}
