package pro.joaosousa.queuedisplay.tv.ui.zones.video

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSourceUtil
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import java.io.File
import java.io.IOException
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * QUMS-52, offline: a direct video file plays with no network once it has been read through the
 * cache, keyed by its URL. The cache is the layer ExoPlayer reads through, so reading it to the
 * end stands for a full play.
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
class VideoFileCacheTest {

    @get:Rule
    val folder = TemporaryFolder()

    private val server = MockWebServer()
    private val requests = mutableListOf<String>()
    private lateinit var cache: VideoFileCache
    private lateinit var databases: StandaloneDatabaseProvider

    // Two files of a size that needs more than one read, with content that tells them apart.
    private val loop = ByteArray(300_000) { (it % 251).toByte() }
    private val other = ByteArray(120_000) { (it % 13).toByte() }

    @Before
    fun setUp() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requests += request.path.orEmpty()
                val body = when (request.path) {
                    "/loop.mp4" -> loop
                    "/other.mp4" -> other
                    else -> return MockResponse().setResponseCode(404)
                }
                return MockResponse().setHeader("Accept-Ranges", "none").setBody(Buffer().write(body))
            }
        }
        server.start()
        databases = StandaloneDatabaseProvider(RuntimeEnvironment.getApplication())
        cache = VideoFileCache(folder.newFolder("video-cache"), VideoFileCache.MAX_BYTES, databases)
    }

    @After
    fun tearDown() {
        cache.release()
        databases.close()
        runCatching { server.shutdown() }
    }

    private fun play(path: String): ByteArray {
        val source = cache.dataSourceFactory(DefaultHttpDataSource.Factory()).createDataSource()
        return source.readAll(DataSpec(Uri.parse(server.url(path).toString())))
    }

    private fun DataSource.readAll(spec: DataSpec): ByteArray = try {
        open(spec)
        DataSourceUtil.readToEnd(this)
    } finally {
        close()
    }

    @Test
    fun `a file played once is read again from disk with the server gone`() {
        assertArrayEquals(loop, play("/loop.mp4"))
        assertEquals(listOf("/loop.mp4"), requests)

        server.shutdown()
        assertArrayEquals(loop, play("/loop.mp4"))
    }

    @Test
    fun `a file never played is not there when offline`() {
        assertArrayEquals(loop, play("/loop.mp4"))
        server.shutdown()
        assertThrows(IOException::class.java) { play("/other.mp4") }
    }

    @Test
    fun `each URL has its own entry`() {
        assertArrayEquals(loop, play("/loop.mp4"))
        assertArrayEquals(other, play("/other.mp4"))
        server.shutdown()
        assertArrayEquals(loop, play("/loop.mp4"))
        assertArrayEquals(other, play("/other.mp4"))
    }

    @Test
    fun `the cache keeps at most its size, dropping the least recently played`() {
        val small = VideoFileCache(File(folder.newFolder(), "small"), 200_000L, databases)
        try {
            fun playThrough(path: String) =
                small.dataSourceFactory(DefaultHttpDataSource.Factory()).createDataSource().readAll(DataSpec(Uri.parse(server.url(path).toString())))
            playThrough("/loop.mp4")
            playThrough("/other.mp4")
            requests.clear()
            server.shutdown()
            // loop.mp4 alone is over the limit, so it went when other.mp4 arrived; other.mp4 stayed.
            assertArrayEquals(other, playThrough("/other.mp4"))
            assertThrows(IOException::class.java) { playThrough("/loop.mp4") }
        } finally {
            small.release()
        }
    }
}
