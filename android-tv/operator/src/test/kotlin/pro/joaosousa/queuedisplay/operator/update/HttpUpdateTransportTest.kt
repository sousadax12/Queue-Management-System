package pro.joaosousa.queuedisplay.operator.update

import com.sun.net.httpserver.HttpServer
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** The real `HttpURLConnection` client against a local JDK HTTP server. */
class HttpUpdateTransportTest {

    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var server: HttpServer
    private var status = 200
    private var body = ByteArray(0)
    private val userAgents = mutableListOf<String?>()

    private val transport by lazy { HttpUpdateTransport(UpdateFixtures.config(temp.root)) }

    @Before
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/file") { exchange ->
                userAgents += exchange.requestHeaders.getFirst("User-Agent")
                exchange.sendResponseHeaders(status, if (body.isEmpty()) -1 else body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
            // GitHub answers an asset download with a redirect to its storage host.
            createContext("/redirect") { exchange ->
                exchange.responseHeaders.add("Location", "/file")
                exchange.sendResponseHeaders(302, -1)
                exchange.close()
            }
            start()
        }
    }

    @After
    fun stop() = server.stop(0)

    private fun url(path: String) = "http://127.0.0.1:${server.address.port}$path"

    @Test
    fun `returns a text body and identifies itself`() = runBlocking {
        body = """[{"tag_name":"operator-v2.0.1"}]""".toByteArray()

        assertEquals("""[{"tag_name":"operator-v2.0.1"}]""", transport.getText(url("/file"), 1024))
        assertEquals(listOf<String?>("queue-operator/2.0.0"), userAgents)
    }

    @Test
    fun `text over the cap is refused`() {
        body = ByteArray(2_000) { 'a'.code.toByte() }

        assertThrows(IOException::class.java) { runBlocking { transport.getText(url("/file"), 1_999) } }
    }

    @Test
    fun `a non-2xx answer is an UpdateHttpException`() {
        status = 403 // GitHub's rate limit
        body = """{"message":"API rate limit exceeded"}""".toByteArray()

        val error = assertThrows(UpdateHttpException::class.java) { runBlocking { transport.getText(url("/file"), 1024) } }
        assertEquals(403, error.code)
    }

    @Test
    fun `downloads through a redirect and returns the SHA-256 of the file`() = runBlocking {
        body = UpdateFixtures.APK
        val target = File(temp.root, "updates/operator.apk.part")
        val progress = mutableListOf<Long>()

        val sha256 = transport.download(url("/redirect"), target, body.size.toLong()) { progress += it }

        assertArrayEquals(body, target.readBytes())
        assertEquals(sha256Of(body), sha256)
        assertEquals(sha256Of(body), target.sha256())
        assertEquals(body.size.toLong(), progress.last())
        assertEquals(progress.sorted(), progress)
    }

    @Test
    fun `a download over the cap fails and leaves no file`() {
        body = UpdateFixtures.APK
        val target = File(temp.root, "operator.apk.part")

        assertThrows(IOException::class.java) {
            runBlocking { transport.download(url("/file"), target, body.size - 1L) {} }
        }
        assertFalse(target.exists())
    }

    @Test
    fun `a failed download replaces nothing and leaves no file`() {
        status = 404
        val target = File(temp.root, "operator.apk.part")

        assertThrows(UpdateHttpException::class.java) { runBlocking { transport.download(url("/file"), target, 1024) {} } }
        assertFalse(target.exists())
        assertTrue(temp.root.list().orEmpty().isEmpty())
    }
}
