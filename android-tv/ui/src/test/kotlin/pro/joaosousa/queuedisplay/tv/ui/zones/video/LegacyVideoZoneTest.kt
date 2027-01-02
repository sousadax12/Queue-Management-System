package pro.joaosousa.queuedisplay.tv.ui.zones.video

import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.webkit.WebViewMediaIntegrityApiStatusConfig
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/**
 * What the zone composes for each kind of URL, that it follows the URL and the lifecycle, and that
 * a failed player is started again. Media3 playback itself is checked on the TV emulator, not here.
 */
@RunWith(RobolectricTestRunner::class)
class LegacyVideoZoneTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val owner = object : LifecycleOwner {
        val registry = LifecycleRegistry.createUnsafe(this).apply {
            currentState = Lifecycle.State.RESUMED
        }
        override val lifecycle: Lifecycle get() = registry
    }

    private var url by mutableStateOf("")
    private var volume by mutableStateOf(0.0)

    private val server = MockWebServer()

    @After
    fun tearDown() {
        server.shutdown()
    }

    private fun setZone(initialUrl: String) {
        url = initialUrl
        compose.setContent {
            CompositionLocalProvider(LocalLifecycleOwner provides owner) {
                LegacyVideoZone(videoUrl = url, videoVolume = volume, modifier = Modifier.size(640.dp, 360.dp))
            }
        }
    }

    private fun assertPlaying(tag: String?) {
        compose.onNodeWithTag(LegacyVideoZoneTags.ZONE).assertIsDisplayed()
        listOf(LegacyVideoZoneTags.YOUTUBE, LegacyVideoZoneTags.DIRECT).forEach {
            if (it == tag) {
                compose.onNodeWithTag(it).assertExists()
            } else {
                compose.onNodeWithTag(it).assertDoesNotExist()
            }
        }
    }

    @Test
    fun `a youtube link composes the iframe player`() {
        setZone(YOUTUBE)
        assertPlaying(LegacyVideoZoneTags.YOUTUBE)
    }

    @Test
    fun `a youtube playlist link composes the iframe player`() {
        setZone("https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs")
        assertPlaying(LegacyVideoZoneTags.YOUTUBE)
    }

    @Test
    fun `empty, id-less youtube and garbage urls leave the zone black`() {
        setZone("")
        assertPlaying(null)
        url = "https://www.youtube.com/playlist?list="
        assertPlaying(null)
        url = "garbage"
        assertPlaying(null)
    }

    @Test
    fun `a new url switches the player in place`() {
        setZone("garbage")
        assertPlaying(null)
        url = YOUTUBE
        assertPlaying(LegacyVideoZoneTags.YOUTUBE)
        url = ""
        assertPlaying(null)
    }

    @Test
    fun `the player is released on stop and back on start`() {
        setZone(YOUTUBE)
        assertPlaying(LegacyVideoZoneTags.YOUTUBE)

        compose.runOnIdle { owner.registry.currentState = Lifecycle.State.CREATED }
        assertPlaying(null)

        compose.runOnIdle { owner.registry.currentState = Lifecycle.State.RESUMED }
        assertPlaying(LegacyVideoZoneTags.YOUTUBE)
    }

    @Test
    fun `a player whose renderer is killed is destroyed and replaced by a new one`() {
        setZone(YOUTUBE)
        val first = webView()

        // What a low-memory box does to the video: the WebView's renderer process is killed.
        compose.runOnIdle {
            shadowOf(first).webViewClient.onRenderProcessGone(first, RendererKilled)
        }
        // The test clock runs through the pause before the retry.
        compose.waitUntil(timeoutMillis = 2 * videoRetryDelayMillis(1)) {
            findWebView().let { it != null && it !== first }
        }

        assertPlaying(LegacyVideoZoneTags.YOUTUBE)
        assertNotSame(first, webView())
        assertTrue(shadowOf(first).wasDestroyCalled())
    }

    private fun loadedPage(): String = shadowOf(webView()).lastLoadDataWithBaseURL.data

    @Test
    fun `a youtube queue with sound off plays muted, and with sound on plays unmuted`() {
        setZone(YOUTUBE)
        val muted = webView()
        assertTrue("mute: 1" in loadedPage())

        volume = 1.0
        compose.waitForIdle()
        val unmuted = webView()
        assertNotSame(muted, unmuted)
        assertTrue("mute: 0" in loadedPage())
        assertTrue(shadowOf(muted).wasDestroyCalled())

        volume = 0.0
        compose.waitForIdle()
        assertTrue("mute: 1" in loadedPage())
    }

    @Test
    fun `the youtube webview offers the media integrity api to no page`() {
        assertEquals(
            WebViewMediaIntegrityApiStatusConfig.WEBVIEW_MEDIA_INTEGRITY_API_DISABLED,
            YOUTUBE_MEDIA_INTEGRITY.defaultStatus,
        )
        assertTrue(YOUTUBE_MEDIA_INTEGRITY.overrideRules.isEmpty())
    }

    @Test
    fun `a video file that fails is started again after a pause that doubles each time`() {
        // Issue #97: a file link stayed black for good after one error, until the app restarted.
        val requests = AtomicInteger()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests.incrementAndGet()
                return MockResponse().setResponseCode(503)
            }
        }
        // The pauses run on the test clock; Media3 loads on its own threads in real time.
        compose.mainClock.autoAdvance = false
        setZone(server.url("/promo.mp4").toString())
        runFramesUntil { directPlayerShown() }

        for (failures in 1..2) {
            runFramesUntil { !directPlayerShown() }
            val asked = requests.get()
            compose.mainClock.advanceTimeBy(videoRetryDelayMillis(failures) - 100)
            assertFalse("New player before pause $failures ended", directPlayerShown())
            compose.mainClock.advanceTimeBy(200)
            assertTrue("No new player after pause $failures", directPlayerShown())
            runFramesUntil { requests.get() > asked }
        }
    }

    @Test
    fun `a player that plays again waits the first pause again after its next failure`() {
        // Issue #97: the pause goes back to 10 s once the video plays. Files and YouTube share the
        // restart; only YouTube can report playing here, as Robolectric has no video decoder.
        setZone(YOUTUBE)
        compose.mainClock.autoAdvance = false
        var current = webView()
        fun failAndAwaitNewPlayerAfter(pauseMillis: Long) {
            compose.runOnIdle { shadowOf(current).webViewClient.onRenderProcessGone(current, RendererKilled) }
            runFramesUntil { findWebView() == null }
            compose.mainClock.advanceTimeBy(pauseMillis - 100)
            assertNull("New player before the pause ended", findWebView())
            compose.mainClock.advanceTimeBy(200)
            current = webView()
        }

        failAndAwaitNewPlayerAfter(videoRetryDelayMillis(1))
        failAndAwaitNewPlayerAfter(videoRetryDelayMillis(2))
        // What the page calls when YouTube reports the video playing.
        compose.runOnIdle {
            val bridge = checkNotNull(shadowOf(current).getJavascriptInterface(YOUTUBE_BRIDGE))
            bridge.javaClass.getMethod("onPlaying").invoke(bridge)
        }
        failAndAwaitNewPlayerAfter(videoRetryDelayMillis(1))
    }

    @Test
    fun `retries wait longer after each failure in a row, up to five minutes`() {
        assertEquals(10_000L, videoRetryDelayMillis(1))
        assertEquals(20_000L, videoRetryDelayMillis(2))
        assertEquals(40_000L, videoRetryDelayMillis(3))
        assertEquals(300_000L, videoRetryDelayMillis(6))
        assertEquals(300_000L, videoRetryDelayMillis(1_000))
    }

    private fun directPlayerShown(): Boolean =
        compose.onAllNodesWithTag(LegacyVideoZoneTags.DIRECT).fetchSemanticsNodes().isNotEmpty()

    /** With the test clock held, moves it a frame at a time, so the zone recomposes, until [condition] holds. */
    private fun runFramesUntil(condition: () -> Boolean) = compose.waitUntil(timeoutMillis = 30_000) {
        compose.mainClock.advanceTimeByFrame()
        condition()
    }

    private fun webView(): WebView = compose.runOnIdle {
        checkNotNull(findWebView()) { "No WebView in the zone" }
    }

    private fun findWebView(): WebView? {
        fun find(view: View): WebView? = when (view) {
            is WebView -> view
            is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { find(view.getChildAt(it)) }
            else -> null
        }
        return find(compose.activity.window.decorView)
    }

    private object RendererKilled : RenderProcessGoneDetail() {
        override fun didCrash() = false
        override fun rendererPriorityAtExit() = 0
    }

    private companion object {
        const val YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    }
}
