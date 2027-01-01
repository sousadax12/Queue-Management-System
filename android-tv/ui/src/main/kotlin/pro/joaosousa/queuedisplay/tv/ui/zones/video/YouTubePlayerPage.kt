package pro.joaosousa.queuedisplay.tv.ui.zones.video

/** The name of the JavaScript bridge the page reports errors through. */
internal const val YOUTUBE_BRIDGE = "QmsVideoBridge"

/**
 * The HTML page hosting the YouTube IFrame player for [video]: autoplaying, looping, with no
 * controls, as Flutter's `youtube_player_flutter` flags (`mute: true`, `loop: true`, captions on).
 * It is **muted** unless [muted] is false, which is a queue's Video sound switch being on. If the
 * WebView blocks autoplay with sound, the page mutes the player and plays on: a silent video
 * beats a black area. Each start of playback calls `QmsVideoBridge.onPlaying()`.
 *
 * A single video starts again when it ends. A playlist plays in order and starts again after its
 * last video; the player does both by itself (`loop`), and the `ENDED` handler is the backup.
 *
 * A failure to load the IFrame API, or a player error the page cannot get past, calls
 * `QmsVideoBridge.onError(code)`. The page gets past two kinds of error on its own:
 *
 * - One video of a playlist cannot play (removed, or its owner forbids embedding): the page moves
 *   on to the next one. Only when every video fails in a row does it report the error.
 * - The playlist itself cannot be loaded and the link named a video
 *   ([LegacyVideo.YouTube.Playlist.startVideoId]): the page plays that video alone.
 *
 * The player is a centred 16:9 box, as Flutter's `YoutubePlayer` was, not the whole page.
 * YouTube lays captions out against the player, not the picture: in a player filling a 4:3
 * area they fall into the black bar under the picture, where home's news ticker runs.
 *
 * [origin] is the page's base URL (`https://<applicationId>`), which YouTube needs as the
 * embedding origin and referrer. The ids are safe to inline: [classifyLegacyVideoUrl] only lets
 * ids made of `[A-Za-z0-9_-]` through.
 */
internal fun youTubePlayerPage(video: LegacyVideo.YouTube, origin: String, muted: Boolean = true): String {
    val videoId: String?
    val listVars: String
    when (video) {
        is LegacyVideo.YouTube.Video -> {
            videoId = video.videoId
            // A playlist of the one video is how the IFrame player loops a single video.
            listVars = "playlist: '${video.videoId}'"
        }
        is LegacyVideo.YouTube.Playlist -> {
            videoId = video.startVideoId
            listVars = "listType: 'playlist', list: '${video.playlistId}'"
        }
    }
    val videoIdOption = videoId?.let { "videoId: '$it'," }.orEmpty()
    val onReadyVolume = if (muted) "mute" else "unMute"
    val fallbackVideo = (video as? LegacyVideo.YouTube.Playlist)?.startVideoId?.let { "'$it'" } ?: "null"
    return """
        <!doctype html>
        <html>
        <head>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
          html, body { margin: 0; width: 100%; height: 100%; background: #000; overflow: hidden; }
          /* The largest 16:9 box that fits, centred. YT.Player swaps the div for an iframe
             that keeps the id, so these rules size the player itself. */
          #player {
            position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
            width: 100vw; height: 56.25vw;
          }
          @media (min-aspect-ratio: 16/9) {
            #player { width: 177.78vh; height: 100vh; }
          }
        </style>
        </head>
        <body>
        <div id="player"></div>
        <script>
          function fail(code) { $YOUTUBE_BRIDGE.onError(code); }
          // The link's own video, played alone if its playlist cannot be loaded. Used once.
          var fallbackVideo = $fallbackVideo;
          // Player errors since a video last played.
          var errors = 0;
          function videoCount(player) {
            return ((player.getPlaylist && player.getPlaylist()) || []).length;
          }
          function onYouTubeIframeAPIReady() {
            new YT.Player('player', {
              width: '100%',
              height: '100%',
              $videoIdOption
              playerVars: {
                autoplay: 1, mute: ${if (muted) 1 else 0}, loop: 1, $listVars, controls: 0, disablekb: 1,
                fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, cc_load_policy: 1,
                origin: '$origin'
              },
              events: {
                onReady: function (e) { e.target.$onReadyVolume(); e.target.playVideo(); },
                onAutoplayBlocked: function (e) { e.target.mute(); e.target.playVideo(); },
                onStateChange: function (e) {
                  if (e.data === YT.PlayerState.PLAYING) { errors = 0; $YOUTUBE_BRIDGE.onPlaying(); }
                  if (e.data === YT.PlayerState.ENDED) {
                    var count = videoCount(e.target);
                    if (count < 2) { e.target.seekTo(0, true); e.target.playVideo(); }
                    else if (e.target.getPlaylistIndex() >= count - 1) { e.target.playVideoAt(0); }
                  }
                },
                onError: function (e) {
                  var count = videoCount(e.target);
                  errors++;
                  if (count > 1 && errors < count) {
                    e.target.nextVideo();
                  } else if (count === 0 && fallbackVideo) {
                    var id = fallbackVideo;
                    fallbackVideo = null;
                    e.target.loadVideoById(id);
                  } else {
                    fail(e.data);
                  }
                }
              }
            });
          }
        </script>
        <script src="https://www.youtube.com/iframe_api" onerror="fail(-1)"></script>
        </body>
        </html>
    """.trimIndent()
}
