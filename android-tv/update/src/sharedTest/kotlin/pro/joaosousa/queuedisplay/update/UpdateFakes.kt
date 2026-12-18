package pro.joaosousa.queuedisplay.update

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

    /** Why this box would ask for a confirmation; null when it installs silently. */
    var blocker: String? = null

    override fun silentInstallBlocker(): String? = blocker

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

fun sha256Of(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

/** A release feed with one stable release holding both apps, as the release workflow publishes it. */
object UpdateFixtures {
    /** The operator app's name in a release's files; most tests update that app. */
    const val ARTIFACT = "queue-operator"
    const val TV_ARTIFACT = "queue-display-tv"

    const val FEED_URL = "https://api.github.test/repos/owner/repo/releases?per_page=50"
    const val DOWNLOADS = "https://github.test/owner/repo/releases/download"

    val APK = ByteArray(40_000) { (it % 251).toByte() }

    fun release(
        tag: String,
        publishedAt: String,
        prerelease: Boolean = false,
        draft: Boolean = false,
        assets: List<String> = listOf(ARTIFACT, TV_ARTIFACT).flatMap { listOf(apkName(it, tag), ReleaseFeed.manifestAsset(it)) },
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
        artifact: String = ARTIFACT,
    ): String = """{"versionCode":$versionCode,"versionName":"$versionName","minSdk":$minSdk,""" +
        """"apk":"$artifact-$versionName.apk","sha256":"$sha256","size":$size}"""

    private fun apkName(artifact: String, tag: String) = "$artifact-${tag.removePrefix(ReleaseFeed.TAG_PREFIX)}.apk"

    fun manifestUrl(tag: String, artifact: String = ARTIFACT) = "$DOWNLOADS/$tag/${ReleaseFeed.manifestAsset(artifact)}"

    fun apkUrl(tag: String, artifact: String = ARTIFACT) = "$DOWNLOADS/$tag/${apkName(artifact, tag)}"

    /** A transport that offers [versionName] ([versionCode]) of the app named [artifact] as the newest release. */
    fun transportOffering(
        versionCode: Long,
        versionName: String,
        apk: ByteArray = APK,
        artifact: String = ARTIFACT,
    ): FakeUpdateTransport {
        val tag = "operator-v$versionName"
        return FakeUpdateTransport().apply {
            texts[FEED_URL] = feed(release(tag, "2026-12-20T10:00:00Z"))
            texts[manifestUrl(tag, artifact)] = manifest(versionCode, versionName, apk, artifact = artifact)
            files[apkUrl(tag, artifact)] = apk
        }
    }

    fun config(
        downloadDir: File,
        versionCode: Long = 1001,
        sdkInt: Int = 34,
        feedUrl: String = FEED_URL,
        artifact: String = ARTIFACT,
        unattended: Boolean = false,
    ) = UpdateConfig(
        artifact = artifact,
        feedUrl = feedUrl,
        versionCode = versionCode,
        versionName = "2.0.0",
        sdkInt = sdkInt,
        downloadDir = downloadDir,
        allowCleartext = false,
        unattended = unattended,
    )
}
