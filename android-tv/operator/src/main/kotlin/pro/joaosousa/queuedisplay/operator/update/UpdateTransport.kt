package pro.joaosousa.queuedisplay.operator.update

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

/** The network side of the updater. Tests replace it with a fake. */
interface UpdateTransport {

    /** @throws IOException on a network failure, a non-2xx answer or a body over [maxBytes]. */
    suspend fun getText(url: String, maxBytes: Int): String

    /**
     * Downloads [url] into [target], replacing it, and returns the SHA-256 of what was written as
     * lower-case hex. [onProgress] gets the bytes written so far.
     *
     * @throws IOException on a network failure, a non-2xx answer or a body over [maxBytes]; the
     * partial file is deleted.
     */
    suspend fun download(url: String, target: File, maxBytes: Long, onProgress: (bytes: Long) -> Unit): String
}

/** The server answered, but not with a 2xx. */
class UpdateHttpException(val code: Int) : IOException("HTTP $code")

/**
 * [UpdateTransport] over `HttpURLConnection`, like the RSS fetcher in `:data`: no extra dependency
 * for a few GETs per launch. Redirects are followed, which GitHub's asset downloads need.
 */
class HttpUpdateTransport @Inject constructor(private val config: UpdateConfig) : UpdateTransport {

    override suspend fun getText(url: String, maxBytes: Int): String = withContext(Dispatchers.IO) {
        open(url) { input ->
            val out = ByteArrayOutputStream()
            input.copyCapped(maxBytes.toLong()) { buffer, read -> out.write(buffer, 0, read) }
            out.toString(Charsets.UTF_8.name())
        }
    }

    override suspend fun download(url: String, target: File, maxBytes: Long, onProgress: (bytes: Long) -> Unit): String =
        withContext(Dispatchers.IO) {
            val digest = MessageDigest.getInstance("SHA-256")
            try {
                target.parentFile?.mkdirs()
                open(url) { input ->
                    target.outputStream().use { out ->
                        var written = 0L
                        input.copyCapped(maxBytes) { buffer, read ->
                            ensureActive()
                            out.write(buffer, 0, read)
                            digest.update(buffer, 0, read)
                            written += read
                            onProgress(written)
                        }
                    }
                }
            } catch (e: Throwable) {
                target.delete()
                throw e
            }
            digest.digest().toHex()
        }

    private inline fun <T> open(url: String, read: (InputStream) -> T): T {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MILLIS
            connection.readTimeout = TIMEOUT_MILLIS
            connection.instanceFollowRedirects = true
            // GitHub's API refuses requests without a User-Agent, and asks for this Accept.
            connection.setRequestProperty("User-Agent", "queue-operator/${config.versionName}")
            connection.setRequestProperty("Accept", "application/vnd.github+json, application/octet-stream")
            val code = connection.responseCode
            if (code !in 200..299) throw UpdateHttpException(code)
            return connection.inputStream.use(read)
        } finally {
            connection.disconnect()
        }
    }

    private inline fun InputStream.copyCapped(max: Long, sink: (buffer: ByteArray, read: Int) -> Unit) {
        val buffer = ByteArray(BUFFER_BYTES)
        var total = 0L
        while (true) {
            val read = read(buffer)
            if (read < 0) return
            total += read
            if (total > max) throw IOException("Body larger than $max bytes")
            sink(buffer, read)
        }
    }

    private companion object {
        const val BUFFER_BYTES = 64 * 1024
        const val TIMEOUT_MILLIS = 15_000
    }
}

internal fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

/** The SHA-256 of a file as lower-case hex. */
internal fun File.sha256(): String {
    val digest = MessageDigest.getInstance("SHA-256")
    inputStream().use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            digest.update(buffer, 0, read)
        }
    }
    return digest.digest().toHex()
}
