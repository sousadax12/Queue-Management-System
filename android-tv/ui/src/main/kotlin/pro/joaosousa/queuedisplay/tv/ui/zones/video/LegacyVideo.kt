package pro.joaosousa.queuedisplay.tv.ui.zones.video

import java.net.URI
import java.net.URISyntaxException
import java.net.URLDecoder

/**
 * What a queue's legacy `videoURL` asks the video zone to play. It started as a port of the URL
 * handling in Flutter's `VideoPlayerWidget` (`lib/widgets/video_player_widget.dart`, design F9)
 * and adds YouTube playlists, which Flutter rejects:
 *
 * - `youtube.com` links play the `v` query parameter, `youtu.be` links their first path segment.
 * - A YouTube link with a `list` parameter plays that playlist, starting at the link's video when
 *   it has one. A mix (a `list` starting with `RD`) is not a playlist: see [YouTube.Playlist].
 * - Anything else is a direct URL for the media player. Its path extension picks the format:
 *   `.m3u8` is HLS, `.mpd` is DASH, the rest is a progressive file such as MP4.
 *
 * Rejected and empty URLs leave the zone black, as Flutter's errors did.
 *
 * The portal's pre-cutover audit mirrors this by hand (`classifyVideoUrl` in
 * `admin-portal/packages/contract/src/audit/queues.ts`): change both together.
 */
sealed interface LegacyVideo {
    /** No `videoURL`: nothing to play. */
    data object None : LegacyVideo

    /** A direct media URL (MP4, HLS, DASH) for Media3. */
    data class Direct(val url: String) : LegacyVideo {
        /** Read from the path only, so a query string (`.m3u8?token=…`) does not hide it. */
        val format: Format
            get() {
                val path = try {
                    URI(url).path.orEmpty().lowercase()
                } catch (_: URISyntaxException) {
                    ""
                }
                return when {
                    path.endsWith(".m3u8") -> Format.Hls
                    path.endsWith(".mpd") -> Format.Dash
                    else -> Format.Progressive
                }
            }
    }

    /** How Media3 has to load a [Direct] URL. */
    enum class Format {
        /** A single file (MP4, WebM, …); the player sniffs the container. */
        Progressive,

        /** An HLS playlist (`.m3u8`). */
        Hls,

        /** A DASH manifest (`.mpd`). */
        Dash,
    }

    /** Played muted in the YouTube IFrame player. */
    sealed interface YouTube : LegacyVideo {
        /** A single video, looping. */
        data class Video(val videoId: String) : YouTube

        /**
         * A playlist, played in order and started again after its last video.
         *
         * [startVideoId] is the video of a link that names both (`watch?v=…&list=…`). Playback
         * starts there when the playlist contains it, and the zone plays that video alone when
         * the playlist cannot be loaded (private or deleted), as it did before playlists.
         *
         * A mix (`list=RD…`) never gets here. YouTube generates it for whoever is watching, so
         * nobody chose its videos for a counter screen; such a link plays its own video.
         */
        data class Playlist(val playlistId: String, val startVideoId: String? = null) : YouTube
    }

    data class Rejected(val reason: Reason) : LegacyVideo

    enum class Reason {
        /** Not an absolute http(s) URL. */
        Malformed,

        /** A YouTube link with neither a well-formed video id nor a playlist to play. */
        NoYouTubeId,
    }
}

/** Classifies a queue's `videoURL`. Pure: no I/O, no Android types. */
fun classifyLegacyVideoUrl(url: String): LegacyVideo {
    val trimmed = url.trim()
    if (trimmed.isEmpty()) return LegacyVideo.None
    val uri = try {
        URI(trimmed)
    } catch (_: URISyntaxException) {
        return LegacyVideo.Rejected(LegacyVideo.Reason.Malformed)
    }
    val scheme = uri.scheme?.lowercase()
    val host = uri.host?.lowercase()
    if ((scheme != "http" && scheme != "https") || host.isNullOrEmpty()) {
        return LegacyVideo.Rejected(LegacyVideo.Reason.Malformed)
    }
    // Both ids end up in the player's HTML, so only well-formed ones get through.
    val videoId = when {
        host.isHost("youtube.com") -> uri.queryParameter("v")
        host.isHost("youtu.be") -> uri.path?.split('/')?.firstOrNull { it.isNotEmpty() }
        else -> return LegacyVideo.Direct(trimmed)
    }?.takeIf(YOUTUBE_ID::matches)
    val playlistId = uri.queryParameter("list")
        ?.takeIf { YOUTUBE_PLAYLIST_ID.matches(it) && !it.startsWith(YOUTUBE_MIX_PREFIX) }
    return when {
        playlistId != null -> LegacyVideo.YouTube.Playlist(playlistId, startVideoId = videoId)
        videoId != null -> LegacyVideo.YouTube.Video(videoId)
        else -> LegacyVideo.Rejected(LegacyVideo.Reason.NoYouTubeId)
    }
}

private val YOUTUBE_ID = Regex("[A-Za-z0-9_-]{11}")

/** Playlist ids come in several lengths (`PL…`, `UU…`, `OLAK5uy_…`); only the alphabet is fixed. */
private val YOUTUBE_PLAYLIST_ID = Regex("[A-Za-z0-9_-]{2,64}")
private const val YOUTUBE_MIX_PREFIX = "RD"

/** `youtube.com`, `www.youtube.com`, `m.youtube.com`, … */
private fun String.isHost(domain: String) = this == domain || endsWith(".$domain")

private fun URI.queryParameter(name: String): String? =
    rawQuery?.split('&')?.firstNotNullOfOrNull { pair ->
        val key = pair.substringBefore('=')
        if (key == name) URLDecoder.decode(pair.substringAfter('=', ""), "UTF-8") else null
    }
