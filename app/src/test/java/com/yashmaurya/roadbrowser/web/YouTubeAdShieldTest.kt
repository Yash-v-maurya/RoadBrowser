package com.yashmaurya.roadbrowser.web

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * The page script itself is exercised in a browser; these pin down that it ships, does each of
 * its jobs, and can only be installed on YouTube origins.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class YouTubeAdShieldTest {

    private val context: Context = ApplicationProvider.getApplicationContext()

    @Test
    fun scriptShipsAndCoversEveryJob() {
        val loaded = YouTubeAdShield.script(context)
        assertNotNull(loaded)
        val script = loaded!!
        // Ad schedule removed from the player data.
        assertTrue(script.contains("adPlacements"))
        assertTrue(script.contains("ytInitialPlayerResponse"))
        // Ads that still start are muted and skipped.
        assertTrue(script.contains("ad-showing"))
        assertTrue(script.contains("ytp-skip-ad-button"))
        // "Continue watching?" is answered.
        assertTrue(script.contains("continue watching"))
        // Guarded against double installation.
        assertTrue(script.contains("if (window.__rbYtShield) return;"))
    }

    @Test
    fun originsAreYouTubeOnly() {
        assertEquals(
            setOf("https://youtube.com", "https://*.youtube.com", "https://youtube-nocookie.com", "https://*.youtube-nocookie.com"),
            YouTubeAdShield.ORIGINS
        )
    }
}
