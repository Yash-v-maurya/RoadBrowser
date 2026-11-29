package com.yashmaurya.roadbrowser.web

import android.content.Context
import android.util.Log
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.yashmaurya.roadbrowser.data.BrowserPreferences

/**
 * Shields for YouTube's own ads, which the domain list can't reach: YouTube serves its ad
 * schedule from youtube.com and the ad video from the same hosts as the real video.
 *
 * The page script (assets/youtube_shield.js) runs at document start on YouTube origins. It strips
 * the ad schedule out of the player data, mutes and skips any ad that still starts, hides ad cards,
 * and answers "Continue watching?" so music keeps going on a long drive. It is installed in every
 * browser tab and in the hidden car player while Shields is on.
 */
object YouTubeAdShield {

    private const val TAG = "YouTubeAdShield"
    private const val SCRIPT_ASSET = "youtube_shield.js"

    /** Origins the script may run in. `*.` covers subdomains (www, m, music); the bare host is listed too. */
    val ORIGINS: Set<String> = setOf(
        "https://youtube.com",
        "https://*.youtube.com",
        "https://youtube-nocookie.com",
        "https://*.youtube-nocookie.com"
    )

    @Volatile
    private var cachedScript: String? = null

    fun script(context: Context): String? {
        cachedScript?.let { return it }
        return runCatching {
            context.applicationContext.assets.open(SCRIPT_ASSET).bufferedReader().use { it.readText() }
        }.onFailure { Log.w(TAG, "Could not read $SCRIPT_ASSET", it) }
            .getOrNull()
            ?.also { cachedScript = it }
    }

    /**
     * Registers the script on [webView] when Shields is on. Returns true when it was installed.
     * The script guards itself, so a second call for the same WebView is harmless.
     */
    fun install(webView: WebView): Boolean {
        val context = webView.context
        if (!BrowserPreferences.isShieldsEnabled(context)) return false
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return false
        val source = script(context) ?: return false
        return runCatching { WebViewCompat.addDocumentStartJavaScript(webView, source, ORIGINS) }
            .onFailure { Log.w(TAG, "Could not install the YouTube shield", it) }
            .isSuccess
    }
}
