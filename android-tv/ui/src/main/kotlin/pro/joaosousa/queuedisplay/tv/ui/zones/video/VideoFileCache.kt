package pro.joaosousa.queuedisplay.tv.ui.zones.video

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.DatabaseProvider
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import java.io.File

/**
 * A disk cache for direct video files, so a looping file keeps playing with no network after it
 * has played through once. Entries are keyed by the file's URL and the least recently used go
 * first once the cache passes [maxBytes].
 *
 * Only direct files go through it. YouTube is never cached: its developer policies forbid it.
 */
@OptIn(UnstableApi::class)
internal class VideoFileCache(directory: File, maxBytes: Long, databaseProvider: DatabaseProvider) {
    private val cache = SimpleCache(directory, LeastRecentlyUsedCacheEvictor(maxBytes), databaseProvider)

    /** Reads through the cache, fetching from [upstream] what it lacks and keeping it. */
    fun dataSourceFactory(upstream: DataSource.Factory): DataSource.Factory =
        CacheDataSource.Factory()
            .setCache(cache)
            .setUpstreamDataSourceFactory(upstream)
            .setCacheKeyFactory { spec -> spec.uri.toString() }
            // A network error reads what is cached instead of failing the player.
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)

    fun release() = cache.release()

    companion object {
        internal const val MAX_BYTES = 1L shl 30

        private var shared: VideoFileCache? = null

        /**
         * The one cache of this process, in `filesDir`: a [SimpleCache] locks its folder, so a second
         * one on it throws, and the operator app's zones and the display's share this one.
         */
        @Synchronized
        fun shared(context: Context): VideoFileCache = shared ?: VideoFileCache(
            File(context.applicationContext.filesDir, "video-cache"),
            MAX_BYTES,
            StandaloneDatabaseProvider(context.applicationContext),
        ).also { shared = it }
    }
}
