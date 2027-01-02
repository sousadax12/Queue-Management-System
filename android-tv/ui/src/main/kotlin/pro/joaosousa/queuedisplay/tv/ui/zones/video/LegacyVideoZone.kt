package pro.joaosousa.queuedisplay.tv.ui.zones.video

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.compose.ContentFrame
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebViewMediaIntegrityApiStatusConfig
import kotlinx.coroutines.delay

object LegacyVideoZoneTags {
    const val ZONE = "legacyVideoZone"
    const val DIRECT = "legacyVideoZone.direct"
    const val YOUTUBE = "legacyVideoZone.youtube"
}

/**
 * The legacy video area (design F9): the selected queue's `videoURL`, looping, on black.
 *
 * - Direct URLs play in Media3 ExoPlayer at [videoVolume] (0..1; the portal writes 0 or 1). A direct
 *   file is cached on disk ([VideoFileCache]), so it keeps looping offline after one full play.
 * - YouTube links play in the IFrame player in a WebView: a single video on its own, a playlist
 *   in order and then again from its start. It is muted, as Flutter did, unless [videoVolume] is 1.
 * - Empty, rejected (malformed, no YouTube id) and failing URLs leave the area black. Errors are
 *   kept inside the zone, so the rest of the screen carries on. A failed player, file or YouTube,
 *   is started again after a pause ([videoRetryDelayMillis]); a YouTube playlist then starts over.
 *
 * Pass the **live** queue values: a new [videoUrl] tears the old player down and starts the new
 * one, and a new [videoVolume] applies in place (a YouTube player starts again when it crosses 1). Players are released when the zone leaves the
 * composition and whenever the lifecycle drops below STARTED; they start again on the way back.
 */
@Composable
fun LegacyVideoZone(videoUrl: String, videoVolume: Double, modifier: Modifier = Modifier) {
    val video = remember(videoUrl) { classifyLegacyVideoUrl(videoUrl) }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    Box(
        modifier = modifier
            .background(Color.Black)
            .clipToBounds()
            .testTag(LegacyVideoZoneTags.ZONE),
        contentAlignment = Alignment.Center,
    ) {
        if (lifecycle.isAtLeast(Lifecycle.State.STARTED)) {
            // A new URL is a new player: nothing (player, error) carries over from the old one.
            key(video) {
                when (video) {
                    is LegacyVideo.Direct -> DirectVideo(video, videoVolume)
                    // The page's sound is set when it loads, so the other sound setting is a new player.
                    is LegacyVideo.YouTube -> key(videoVolume >= 1.0) { YouTubeVideo(video, unmuted = videoVolume >= 1.0) }
                    LegacyVideo.None, is LegacyVideo.Rejected -> Unit
                }
            }
        }
    }
}

@Composable
private fun DirectVideo(video: LegacyVideo.Direct, volume: Double) {
    RestartAfterFailure { onPlaying, onFailed -> DirectPlayer(video, volume, onPlaying, onFailed) }
}

@OptIn(UnstableApi::class)
@Composable
private fun DirectPlayer(video: LegacyVideo.Direct, volume: Double, onPlaying: () -> Unit, onFailed: () -> Unit) {
    val context = LocalContext.current
    var player by remember { mutableStateOf<ExoPlayer?>(null) }
    DisposableEffect(video) {
        val builder = ExoPlayer.Builder(context)
        if (video.format == LegacyVideo.Format.Progressive) {
            // Adaptive streams are live or segment-by-segment: only a single file is worth keeping whole.
            val cached = VideoFileCache.shared(context).dataSourceFactory(DefaultDataSource.Factory(context))
            builder.setMediaSourceFactory(DefaultMediaSourceFactory(cached))
        }
        val exo = builder.build()
        exo.addListener(
            object : Player.Listener {
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (isPlaying) onPlaying()
                }

                override fun onPlayerError(error: PlaybackException) {
                    onFailed()
                }
            },
        )
        exo.repeatMode = Player.REPEAT_MODE_ONE
        exo.setMediaItem(video.toMediaItem())
        exo.playWhenReady = true
        exo.prepare()
        player = exo
        onDispose {
            player = null
            exo.release()
        }
    }
    val current = player ?: return
    SideEffect { current.volume = volume.toFloat().coerceIn(0f, 1f) }
    ContentFrame(
        player = current,
        modifier = Modifier.fillMaxSize().testTag(LegacyVideoZoneTags.DIRECT),
    )
}

/**
 * The Media3 item for a direct URL. HLS and DASH get an explicit MIME type, so the player picks
 * the adaptive media source from our own classification instead of guessing from the URL again.
 */
internal fun LegacyVideo.Direct.toMediaItem(): MediaItem =
    MediaItem.Builder()
        .setUri(url)
        .setMimeType(
            when (format) {
                LegacyVideo.Format.Hls -> MimeTypes.APPLICATION_M3U8
                LegacyVideo.Format.Dash -> MimeTypes.APPLICATION_MPD
                LegacyVideo.Format.Progressive -> null
            },
        )
        .build()

@Composable
private fun YouTubeVideo(video: LegacyVideo.YouTube, unmuted: Boolean) {
    RestartAfterFailure { onPlaying, onFailed ->
        AndroidView(
            factory = { context ->
                try {
                    youTubeWebView(context, video, unmuted, onPlaying = onPlaying, onError = onFailed)
                } catch (e: RuntimeException) {
                    // No WebView provider on this box (it throws on construction): stay black.
                    onFailed()
                    View(context)
                }
            },
            onRelease = { view -> (view as? WebView)?.releaseQuietly() },
            modifier = Modifier.fillMaxSize().testTag(LegacyVideoZoneTags.YOUTUBE),
        )
    }
}

/**
 * Composes [player] until it fails, then leaves the area black, tears it down and composes a fresh
 * one after a growing pause ([videoRetryDelayMillis]). A counter screen runs for days with nobody
 * to reopen the app, so a failure (no network yet, an outage, a renderer killed for memory) must
 * not leave the area black for good. The player calls `onPlaying` when it plays and `onFailed` when
 * it fails; it may call `onFailed` more than once for one failure.
 */
@Composable
private fun RestartAfterFailure(player: @Composable (onPlaying: () -> Unit, onFailed: () -> Unit) -> Unit) {
    var failures by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    if (failed) {
        LaunchedEffect(failures) {
            delay(videoRetryDelayMillis(failures))
            failed = false
        }
        return
    }
    val onFailed = {
        if (!failed) {
            failures++
            failed = true
        }
    }
    player({ failures = 0 }, onFailed)
}

/**
 * How long the zone stays black after its player's [failures]-th failure in a row before it starts
 * a new player: 10 s, doubling up to 5 minutes. Playing again resets the count.
 */
internal fun videoRetryDelayMillis(failures: Int): Long {
    val doublings = (failures - 1).coerceIn(0, MAX_RETRY_DOUBLINGS)
    return (FIRST_RETRY_MILLIS shl doublings).coerceAtMost(MAX_RETRY_MILLIS)
}

private const val FIRST_RETRY_MILLIS = 10_000L
private const val MAX_RETRY_MILLIS = 5 * 60_000L
private const val MAX_RETRY_DOUBLINGS = 10

/**
 * The player's WebView does not offer the WebView Media Integrity API to its pages.
 *
 * With the API on (WebView's default), YouTube asks for a Play Integrity token whenever a video
 * starts, and WebView gets it from the Play Store's process. On a 1 GB stick that process has been
 * killed for memory by then, so every video of a playlist first waits for the Play Store to start
 * again: 4.5 to 8 s of a 7.5 to 14.5 s gap between videos, measured on a Mi TV Stick (Android 9,
 * WebView 138), with three more Google processes started and killed each time.
 */
internal val YOUTUBE_MEDIA_INTEGRITY: WebViewMediaIntegrityApiStatusConfig =
    WebViewMediaIntegrityApiStatusConfig
        .Builder(WebViewMediaIntegrityApiStatusConfig.WEBVIEW_MEDIA_INTEGRITY_API_DISABLED)
        .build()

@SuppressLint("SetJavaScriptEnabled") // The IFrame player needs it; the page is our own.
private fun youTubeWebView(
    context: android.content.Context,
    video: LegacyVideo.YouTube,
    unmuted: Boolean,
    onPlaying: () -> Unit,
    onError: () -> Unit,
): WebView = WebView(context).apply {
    // The home screen reads the D-pad (queue advancing); the video must never take focus.
    isFocusable = false
    isFocusableInTouchMode = false
    descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
    setBackgroundColor(android.graphics.Color.BLACK)
    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    with(settings) {
        javaScriptEnabled = true
        domStorageEnabled = true
        mediaPlaybackRequiresUserGesture = false
        allowFileAccess = false
        allowContentAccess = false
    }
    // Older WebViews have no such API to switch off, and YouTube plays there without it.
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEBVIEW_MEDIA_INTEGRITY_API_STATUS)) {
        WebSettingsCompat.setWebViewMediaIntegrityApiStatus(settings, YOUTUBE_MEDIA_INTEGRITY)
    }
    // Called on a WebView thread: hop to the main thread before touching Compose state.
    addJavascriptInterface(
        object {
            @JavascriptInterface
            fun onError(@Suppress("UNUSED_PARAMETER") code: Int) {
                post(onError)
            }

            @JavascriptInterface
            fun onPlaying() {
                post(onPlaying)
            }
        },
        YOUTUBE_BRIDGE,
    )
    webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) onError()
        }

        // Without this, a crashed or killed renderer takes the whole app down.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onError()
            return true
        }
    }
    webChromeClient = object : WebChromeClient() {
        // Hides the grey play-button poster WebView shows before the video starts.
        @SuppressLint("UseKtx") // :ui does not depend on core-ktx for one call.
        override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    }
    val origin = "https://${context.packageName}"
    loadDataWithBaseURL(origin, youTubePlayerPage(video, origin, muted = !unmuted), "text/html", "utf-8", null)
}

private fun WebView.releaseQuietly() {
    stopLoading()
    removeJavascriptInterface(YOUTUBE_BRIDGE)
    (parent as? ViewGroup)?.removeView(this)
    destroy()
}
