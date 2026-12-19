package com.adskip;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class AdSkipAccessibilityService extends AccessibilityService {

    private static final String TAG = "AdSkipService";
    private static final long CLICK_COOLDOWN_MS = 1200L;
    private static final long POLL_INTERVAL_MS = 900L;

    private long lastClickAt = 0L;
    private String lastPkg = "";
    private boolean polling = false;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!polling) return;
            if (!isIgnoredPackage(lastPkg)) {
                scanActiveWindow();
            }
            handler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    private static final Set<String> IGNORED_PACKAGES = new HashSet<String>(Arrays.asList(
        "com.adskip",
        "com.android.settings",
        "com.android.systemui",
        "com.google.android.packageinstaller",
        "com.android.packageinstaller",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller"
    ));

    // Exact or safe skip/close button texts (never match "ad", "iklan", "wait", "detik", or "adskip")
    private static final List<String> EXACT_SKIP_LABELS = Arrays.asList(
        "skip", "skip ad", "skip ads", "skip video", "skip now", "skip button",
        "lewati", "lewati iklan", "lewati video",
        "tutup", "tutup iklan", "tutup video", "tombol tutup",
        "close", "close ad", "close video", "close button", "dismiss", "dismiss ad",
        "no thanks", "tidak terima kasih",
        "✕", "✖", "×"
    );

    private static final List<String> SKIP_VIEW_ID_HINTS = Arrays.asList(
        "close-or-skip-button", "close-or-skip", "close-button", "skip-button",
        "skip_button", "skip_btn", "btn_skip", "iv_skip", "tv_skip",
        "close_button", "close_btn", "btn_close", "iv_close", "tv_close",
        "ad_close", "ad_skip", "close_icon", "skip_icon",
        "tt_video_ad_close", "tt_insert_dislike_icon_img", "tt_top_skip",
        "mbridge_iv_close", "mbridge_windwv_close", "mbridge_tv_skip",
        "al_close", "applovin_close", "vungle_close", "ia_iv_close_button"
    );

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        Log.d(TAG, "AdSkipService connected & polling started");
        if (!polling) {
            polling = true;
            handler.postDelayed(pollTask, POLL_INTERVAL_MS);
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) return;
        CharSequence pkgSeq = event.getPackageName();
        String pkg = pkgSeq != null ? pkgSeq.toString() : "";
        if (!pkg.isEmpty()) {
            lastPkg = pkg;
        }
        if (isIgnoredPackage(lastPkg)) return;
        scanActiveWindow();
    }

    private boolean isIgnoredPackage(String pkg) {
        return pkg == null || pkg.isEmpty() || IGNORED_PACKAGES.contains(pkg) || pkg.contains("launcher");
    }

    private void scanActiveWindow() {
        long now = System.currentTimeMillis();
        if (now - lastClickAt < CLICK_COOLDOWN_MS) return;

        AccessibilityNodeInfo rootNode = getRootInActiveWindow();
        if (rootNode == null) return;

        CharSequence rootPkgSeq = rootNode.getPackageName();
        String rootPkg = rootPkgSeq != null ? rootPkgSeq.toString() : "";
        if (isIgnoredPackage(rootPkg)) {
            rootNode.recycle();
            return;
        }

        try {
            traverseAndClick(rootNode, now);
        } finally {
            rootNode.recycle();
        }
    }

    private boolean traverseAndClick(AccessibilityNodeInfo node, long now) {
        if (node == null) return false;

        CharSequence text = node.getText();
        CharSequence desc = node.getContentDescription();
        String viewId = node.getViewIdResourceName();

        String textStr = text != null ? text.toString().toLowerCase().trim() : "";
        String descStr = desc != null ? desc.toString().toLowerCase().trim() : "";
        String idStr = viewId != null ? viewId.toLowerCase().trim() : "";

        boolean isPrivacyNode = idStr.contains("privacy") || descStr.contains("privacy") || textStr.contains("privacy");
        boolean matched = !isPrivacyNode && (isSkipLabel(textStr) || isSkipLabel(descStr) || isSkipViewId(idStr));

        if (matched && !textStr.contains("adskip") && !descStr.contains("adskip")) {
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            boolean reasonableSize = bounds.width() > 16 && bounds.height() > 16 && bounds.width() < 700 && bounds.height() < 260;
            if (reasonableSize) {
                boolean actionOk = tryClickNodeOrParent(node);
                if (!actionOk) {
                    actionOk = dispatchTap(bounds.centerX(), bounds.centerY());
                } else {
                    // For WebView ad SDKs (like Vungle), also send a tap gesture as backup on exact button center
                    if (idStr.contains("close-or-skip") || descStr.equals("close button")) {
                        dispatchTap(bounds.centerX(), bounds.centerY());
                    }
                }
                if (actionOk) {
                    lastClickAt = now;
                    Log.d(TAG, "Clicked skip/close: text='" + textStr + "' desc='" + descStr + "' id='" + idStr + "' bounds=" + bounds.toShortString());
                    return true;
                }
            }
        }

        int childCount = node.getChildCount();
        for (int i = 0; i < childCount; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                boolean clicked = false;
                try {
                    clicked = traverseAndClick(child, now);
                } finally {
                    child.recycle();
                }
                if (clicked) return true;
            }
        }
        return false;
    }

    private boolean dispatchTap(int x, int y) {
        if (x <= 0 || y <= 0) return false;
        Path path = new Path();
        path.moveTo(x, y);
        GestureDescription.Builder builder = new GestureDescription.Builder();
        builder.addStroke(new GestureDescription.StrokeDescription(path, 0, 60));
        return dispatchGesture(builder.build(), null, null);
    }

    private boolean tryClickNodeOrParent(AccessibilityNodeInfo node) {
        if (node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            return true;
        }
        AccessibilityNodeInfo parent = node.getParent();
        int depth = 0;
        while (parent != null && depth < 3) {
            if (parent.isClickable() && parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                parent.recycle();
                return true;
            }
            AccessibilityNodeInfo next = parent.getParent();
            parent.recycle();
            parent = next;
            depth++;
        }
        if (parent != null) parent.recycle();
        return false;
    }

    private boolean isSkipLabel(String str) {
        if (str.isEmpty() || str.length() > 28) return false;
        if (str.equals("ad") || str.equals("iklan") || str.equals("adchoice") || str.equals("adchoices")) {
            return false;
        }
        if (str.contains("adskip") || str.contains("privacy")) return false;
        for (String label : EXACT_SKIP_LABELS) {
            if (str.equals(label)) return true;
        }
        return str.startsWith("skip ")
            || str.startsWith("lewati ")
            || str.startsWith("tutup iklan")
            || str.startsWith("close ad")
            || str.startsWith("close button");
    }

    private boolean isSkipViewId(String idStr) {
        if (idStr.isEmpty() || idStr.contains("privacy")) return false;
        for (String hint : SKIP_VIEW_ID_HINTS) {
            if (idStr.contains(hint)) return true;
        }
        return false;
    }

    @Override
    public void onInterrupt() {
        Log.d(TAG, "Accessibility Service Interrupted");
    }

    @Override
    public void onDestroy() {
        polling = false;
        handler.removeCallbacks(pollTask);
        super.onDestroy();
    }
}
