package pro.joaosousa.queuedisplay.tv.ui.zones.video

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class YouTubePlayerPageTest {

    private fun pageFor(video: LegacyVideo.YouTube) = youTubePlayerPage(video, "https://pro.example.app")

    private val page = pageFor(LegacyVideo.YouTube.Video("dQw4w9WgXcQ"))

    private fun assertHas(fragment: String, page: String = this.page) =
        assertTrue("missing `$fragment`", fragment in page)

    private fun assertLacks(fragment: String, page: String) =
        assertFalse("unexpected `$fragment`", fragment in page)

    @Test
    fun `plays the video muted, autoplaying and looping`() {
        assertHas("videoId: 'dQw4w9WgXcQ'")
        assertHas("mute: 1")
        assertHas("e.target.mute()")
        assertHas("autoplay: 1")
        assertHas("loop: 1, playlist: 'dQw4w9WgXcQ'")
        assertHas("if (count < 2) { e.target.seekTo(0, true); e.target.playVideo(); }")
        assertHas("var fallbackVideo = null;")
    }

    @Test
    fun `plays with sound when the queue's sound switch is on, and falls back to muted if autoplay is blocked`() {
        val page = youTubePlayerPage(LegacyVideo.YouTube.Video("dQw4w9WgXcQ"), "https://pro.example.app", muted = false)
        assertHas("mute: 0", page)
        assertHas("e.target.unMute(); e.target.playVideo();", page)
        assertLacks("onReady: function (e) { e.target.mute();", page)
        assertHas("onAutoplayBlocked: function (e) { e.target.mute(); e.target.playVideo(); }", page)
    }

    @Test
    fun `plays a playlist muted, autoplaying and looping`() {
        val page = pageFor(LegacyVideo.YouTube.Playlist(PLAYLIST))
        assertHas("loop: 1, listType: 'playlist', list: '$PLAYLIST'", page)
        assertHas("mute: 1", page)
        assertHas("autoplay: 1", page)
        // After the last video the playlist starts over.
        assertHas("else if (e.target.getPlaylistIndex() >= count - 1) { e.target.playVideoAt(0); }", page)
        // No video of its own: the playlist starts at its first one, and there is no fallback.
        assertLacks("videoId:", page)
        assertHas("var fallbackVideo = null;", page)
    }

    @Test
    fun `starts a playlist at the link's video and falls back to it`() {
        val page = pageFor(LegacyVideo.YouTube.Playlist(PLAYLIST, startVideoId = "dQw4w9WgXcQ"))
        assertHas("videoId: 'dQw4w9WgXcQ',", page)
        assertHas("loop: 1, listType: 'playlist', list: '$PLAYLIST'", page)
        assertHas("var fallbackVideo = 'dQw4w9WgXcQ';", page)
        assertHas("e.target.loadVideoById(id);", page)
    }

    @Test
    fun `skips a playlist video that cannot play`() {
        assertHas("if (count > 1 && errors < count) {")
        assertHas("e.target.nextVideo();")
        // A video that plays ends the run of errors.
        assertHas("if (e.data === YT.PlayerState.PLAYING) { errors = 0; $YOUTUBE_BRIDGE.onPlaying(); }")
    }

    @Test
    fun `keeps the player a centred 16 to 9 box, so captions sit on the picture`() {
        assertHas("width: 100vw; height: 56.25vw;")
        assertHas("@media (min-aspect-ratio: 16/9)")
        assertHas("#player { width: 177.78vh; height: 100vh; }")
        assertHas("transform: translate(-50%, -50%)")
    }

    @Test
    fun `embeds with the app origin`() {
        assertHas("origin: 'https://pro.example.app'")
    }

    @Test
    fun `reports player and loading errors through the bridge`() {
        assertHas("$YOUTUBE_BRIDGE.onError(code)")
        assertHas("fail(e.data);")
        assertHas("""src="https://www.youtube.com/iframe_api" onerror="fail(-1)"""")
    }

    private companion object {
        const val PLAYLIST = "PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs"
    }
}
