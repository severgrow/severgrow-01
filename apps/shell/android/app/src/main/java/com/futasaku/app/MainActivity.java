package com.futasaku.app;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** Losing the page twice within this time means it cannot run at all: then the app closes, as Android would do. */
    private static final long AGAIN_MS = 20_000;
    private static long lostAt = -AGAIN_MS;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Android throws a page away when memory is short (another game, the camera) and closes the whole
        // app with it unless the app answers. Here the game simply opens again: its match is saved.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                long now = SystemClock.elapsedRealtime();
                if (now - lostAt < AGAIN_MS) return false;
                lostAt = now;
                recreate();
                return true;
            }
        });
    }
}
