package com.jurioton.photoinchess;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.util.Log;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Shows the page, which does all the work, and gives it the phone's files. */
public class MainActivity extends Activity {
    // An address that Android sets aside for pages inside apps. Nothing is ever requested from the internet.
    private static final String HOST = "appassets.androidplatform.net", START = "https://" + HOST + "/index.html";
    private static final int PICK_FILE = 1, PICK_FOLDER = 2, OLDEST_WEBVIEW = 90;

    private final ExecutorService background = Executors.newSingleThreadExecutor();
    private final Map<String, byte[]> picked = new ConcurrentHashMap<>();   // folders on their way to the page
    private Storage storage;
    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> fileAnswer;
    private int folderAsk = -1;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        storage = new Storage(this);
        background.execute(() -> CacheFiles.clear(this));
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.dark));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT < 30) return v.onApplyWindowInsets(insets);
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        openPage();
        if (tooOld()) new AlertDialog.Builder(this)
            .setTitle("An update is needed")
            .setMessage("This app uses “Android System WebView”, and the one on this phone is too old. Update it and Chrome in the Play Store, then open this app again.")
            .setPositiveButton("OK", null).show();
    }

    private static boolean tooOld() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        try { return p != null && Integer.parseInt(p.versionName.split("\\.")[0]) < OLDEST_WEBVIEW; } catch (RuntimeException e) { return false; }
    }

    private void openPage() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Phone(), "Phone");
        web.setWebViewClient(new Page());
        web.setWebChromeClient(new Picker());
        root.addView(web);
        web.loadUrl(START);
    }

    private class Page extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String path = String.valueOf(r.getUrl().getPath());
            try {
                if (!HOST.equals(r.getUrl().getHost()) || path.contains("..")) throw new IOException(path);
                byte[] folder = picked.remove(path);
                InputStream in = folder != null ? new ByteArrayInputStream(folder) : getAssets().open("page" + path);
                return new WebResourceResponse(typeOf(path), path.matches(".*\\.(html|js|css)") ? "utf-8" : null, in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }
        }

        private String typeOf(String path) {
            return path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".jpg") ? "image/jpeg"
                : path.endsWith(".woff2") ? "font/woff2" : path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".txt") ? "text/plain" : "application/octet-stream";
        }

        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }

        // The page runs in its own process. If Android ends that one, start the page again instead of closing.
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            root.removeView(v);
            v.destroy();
            folderAsk = -1;
            answerFile(null);
            openPage();
            return true;
        }
    }

    // ---- Picking files ----

    private class Picker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> answer, FileChooserParams params) {
            answerFile(null);
            fileAnswer = answer;
            String accept = String.join(",", params.getAcceptTypes());
            // Not the photo picker: that one hides the file's name, which parts 1 and 2 need.
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(accept.startsWith("image/") ? accept : "*/*");
            if (accept.equals(".zip")) i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/zip", "application/x-zip-compressed", "application/octet-stream" });
            try { startActivityForResult(i, PICK_FILE); } catch (ActivityNotFoundException e) { fileAnswer = null; return false; }
            return true;
        }
    }

    private void answerFile(Uri uri) {
        if (fileAnswer != null) fileAnswer.onReceiveValue(uri == null ? null : new Uri[] { uri });
        fileAnswer = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK_FILE) {
            if (uri == null) { answerFile(null); return; }
            background.execute(() -> {
                Uri photo = uri;
                try { photo = storage.readable(uri); } catch (IOException | RuntimeException e) { Log.w("Photo", "Not converted", e); }
                Uri ready = photo;
                runOnUiThread(() -> answerFile(ready));
            });
        } else if (request == PICK_FOLDER) {
            int ask = folderAsk;
            folderAsk = -1;
            if (ask < 0) return;
            if (uri == null) { answer(ask, "cancelled", ""); return; }
            run(ask, () -> {
                String path = "/picked/" + ask + ".zip";
                picked.put(path, storage.readFolder(uri));
                return path;
            });
        }
    }

    // ---- What the page can ask for. Each answer goes back through phoneAnswer(ask, how, text). ----

    private interface Job { String run() throws IOException; }

    private void run(int ask, Job job) {
        background.execute(() -> {
            try { answer(ask, "done", job.run()); }
            catch (IOException | RuntimeException | OutOfMemoryError e) {
                Log.w("Photo", "Failed", e);
                answer(ask, "failed", e instanceof IOException && e.getMessage() != null ? e.getMessage() : "");
            }
        });
    }

    private void answer(int ask, String how, String text) {
        runOnUiThread(() -> web.evaluateJavascript("phoneAnswer(" + ask + "," + JSONObject.quote(how) + "," + JSONObject.quote(text) + ")", null));
    }

    private class Phone {
        @JavascriptInterface public void saveFolder(int ask, String name, String zip) {
            run(ask, () -> storage.saveFolder(name, Base64.decode(zip, Base64.DEFAULT)));
        }

        @JavascriptInterface public void savePhoto(int ask, String name, String png) {
            run(ask, () -> { storage.savePhoto(name, Base64.decode(png, Base64.DEFAULT)); return name; });
        }

        @JavascriptInterface public void share(int ask, String name, String bytes) {
            run(ask, () -> {
                File f = CacheFiles.create(MainActivity.this, name.replace('/', ' '));
                try (OutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(bytes, Base64.DEFAULT)); }
                Uri uri = CacheFiles.uriOf(MainActivity.this, f);
                Intent send = new Intent(Intent.ACTION_SEND).setType(getContentResolver().getType(uri))
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(name, uri));
                runOnUiThread(() -> startActivity(Intent.createChooser(send, null)));
                return "";
            });
        }

        @JavascriptInterface public void pickFolder(int ask) {
            runOnUiThread(() -> {
                folderAsk = ask;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).putExtra(DocumentsContract.EXTRA_INITIAL_URI, Storage.home());
                try { startActivityForResult(i, PICK_FOLDER); }
                catch (ActivityNotFoundException e) { folderAsk = -1; answer(ask, "failed", "This phone has no folder picker. Use the .zip instead."); }
            });
        }

        /** Keeps the screen on while the page is working, because Android pauses apps when it goes off. */
        @JavascriptInterface public void stayOn(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    // Leaving with Back keeps the finished games, as the Home button does.
    @Override public void onBackPressed() {
        web.evaluateJavascript("phoneBack()", closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    @Override protected void onDestroy() {
        answerFile(null);
        background.shutdown();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
