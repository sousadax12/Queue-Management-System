package pro.joaosousa.queuedisplay.operator.update

import java.io.File
import java.io.IOException
import java.security.MessageDigest

/** Serves canned bodies by URL; an unknown URL is a 404. */
class FakeUpdateTransport : UpdateTransport {

    val texts = mutableMapOf<String, String>()
    val files = mutableMapOf<String, ByteArray>()

    /** Every URL asked for, in order. */
    val requests = mutableListOf<String>()

    /** Thrown by every request while set. */
    var failure: IOException? = null

    override suspend fun getText(url: String, maxBytes: Int): String {
        requests += url
        failure?.let { throw it }
        return texts[url] ?: throw UpdateHttpException(404)
    }

    override suspend fun download(url: String, target: File, maxBytes: Long, onProgress: (bytes: Long) -> Unit): String {
        requests += url
        failure?.let { throw it }
        val bytes = files[url] ?: throw UpdateHttpException(404)
        if (bytes.size > maxBytes) throw IOException("Body larger than $maxBytes bytes")
        target.parentFile?.mkdirs()
        target.writeBytes(bytes)
        onProgress(bytes.size / 2L)
        onProgress(bytes.size.toLong())
        return sha256Of(bytes)
    }
}

/** Records what it was asked to install and answers [result]. */
class FakeApkInstaller : ApkInstaller {

    var result: InstallResult = InstallResult.Installed

    /** The bytes of each APK handed over. */
    val installed = mutableListOf<ByteArray>()

    override suspend fun install(apk: File): InstallResult {
        installed += apk.readBytes()
        return result
    }
}

class FakeUpdateClock(var now: Long = 0) : UpdateClock {
    override fun elapsedMillis(): Long = now
}

fun sha256Of(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).toHex()

/** A release feed with one stable operator release, as the release workflow publishes it. */
object UpdateFixtures {
    const val FEED_URL = "https://api.github.test/repos/owner/repo/releases?per_page=50"
    const val DOWNLOADS = "https://github.test/owner/repo/releases/download"

    val APK = ByteArray(40_000) { (it % 251).toByte() }

    fun release(
        tag: String,
        publishedAt: String,
        prerelease: Boolean = false,
        draft: Boolean = false,
        assets: List<String> = listOf("queue-operator-${tag.removePrefix("operator-v")}.apk", ReleaseFeed.MANIFEST_ASSET),
    ): String {
        val assetsJson = assets.joinToString(",") { """{"name":"$it","browser_download_url":"$DOWNLOADS/$tag/$it","size":1}""" }
        return """{"tag_name":"$tag","name":"Operator","draft":$draft,"prerelease":$prerelease,""" +
            """"published_at":"$publishedAt","assets":[$assetsJson]}"""
    }

    fun feed(vararg releases: String): String = releases.joinToString(",", "[", "]")

    fun manifest(
        versionCode: Long,
        versionName: String,
        apk: ByteArray = APK,
        minSdk: Int = 26,
        sha256: String = sha256Of(apk),
        size: Long = apk.size.toLong(),
    ): String = """{"versionCode":$versionCode,"versionName":"$versionName","minSdk":$minSdk,""" +
        """"apk":"queue-operator-$versionName.apk","sha256":"$sha256","size":$size}"""

    fun manifestUrl(tag: String) = "$DOWNLOADS/$tag/${ReleaseFeed.MANIFEST_ASSET}"

    fun apkUrl(tag: String) = "$DOWNLOADS/$tag/queue-operator-${tag.removePrefix("operator-v")}.apk"

    /** A transport that offers [versionName] ([versionCode]) as the newest release. */
    fun transportOffering(versionCode: Long, versionName: String, apk: ByteArray = APK): FakeUpdateTransport {
        val tag = "operator-v$versionName"
        return FakeUpdateTransport().apply {
            texts[FEED_URL] = feed(release(tag, "2026-12-20T10:00:00Z"))
            texts[manifestUrl(tag)] = manifest(versionCode, versionName, apk)
            files[apkUrl(tag)] = apk
        }
    }

    fun config(downloadDir: File, versionCode: Long = 1001, sdkInt: Int = 34, feedUrl: String = FEED_URL) = UpdateConfig(
        feedUrl = feedUrl,
        versionCode = versionCode,
        versionName = "2.0.0",
        sdkInt = sdkInt,
        downloadDir = downloadDir,
        allowCleartext = false,
    )
}
