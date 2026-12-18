package pro.joaosousa.queuedisplay.update

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull

/** A published release that carries the app's update manifest. */
data class ReleaseCandidate(
    val tag: String,
    val manifestUrl: String,
    /** Every file attached to the release: name to download URL. */
    val assets: Map<String, String>,
)

/**
 * The `<artifact>-update.json` file the release workflow attaches to each release for each app
 * (`.github/workflows/operator-release.yml`), e.g. `queue-operator-update.json`.
 */
data class UpdateManifest(
    val versionCode: Long,
    val versionName: String,
    val minSdk: Int,
    /** The APK's file name among the release's assets. */
    val apk: String,
    /** Lower-case hex. */
    val sha256: String,
    val size: Long,
)

/** A newer build than the running one, ready to download. */
data class AvailableUpdate(
    val versionCode: Long,
    val versionName: String,
    val apkUrl: String,
    val sha256: String,
    val size: Long,
)

/** The feed or the manifest is not what the release workflow publishes. */
class UpdateFormatException(message: String, cause: Throwable? = null) : Exception(message, cause)

/** Reads GitHub's "list releases" answer and the update manifest. Pure, so it is tested on the JVM. */
object ReleaseFeed {

    /**
     * Releases are tagged `operator-v<version>`. The prefix dates from when a release held the
     * operator app only; today each one holds the TV display app too.
     */
    const val TAG_PREFIX = "operator-v"

    /** The update manifest's file name for the app whose release files start with [artifact]. */
    fun manifestAsset(artifact: String): String = "$artifact-update.json"

    private val SHA256 = Regex("[0-9a-f]{64}")

    /**
     * The most recently published release that is neither a draft nor a pre-release and has a file
     * named [manifestAsset], or null. Pre-releases (`operator-v2.1.0-rc.1`) are for the pilot box
     * and are installed by hand; marking a release as a pre-release also stops its rollout.
     */
    fun newestStable(feedJson: String, manifestAsset: String): ReleaseCandidate? {
        val releases = try {
            Json.parseToJsonElement(feedJson).jsonArray
        } catch (e: SerializationException) {
            throw UpdateFormatException("The release feed is not JSON", e)
        } catch (e: IllegalArgumentException) {
            throw UpdateFormatException("The release feed is not a list of releases", e)
        }
        return releases
            .mapNotNull { (it as? JsonObject)?.let { release -> candidate(release, manifestAsset) } }
            .maxByOrNull { it.first }
            ?.second
    }

    /** A release as `published_at` (ISO 8601 UTC, so it sorts as text) to its candidate. */
    private fun candidate(release: JsonObject, manifestAsset: String): Pair<String, ReleaseCandidate>? {
        val tag = release.string("tag_name") ?: return null
        if (!tag.startsWith(TAG_PREFIX)) return null
        if (release.boolean("draft") != false || release.boolean("prerelease") != false) return null
        val publishedAt = release.string("published_at") ?: return null
        val assets = (release["assets"] as? List<*>).orEmpty()
            .mapNotNull { asset ->
                val fields = asset as? JsonObject ?: return@mapNotNull null
                val name = fields.string("name") ?: return@mapNotNull null
                val url = fields.string("browser_download_url") ?: return@mapNotNull null
                name to url
            }
            .toMap()
        val manifestUrl = assets[manifestAsset] ?: return null
        return publishedAt to ReleaseCandidate(tag, manifestUrl, assets)
    }

    /** @throws UpdateFormatException when a field is missing or malformed. */
    fun parseManifest(manifestJson: String): UpdateManifest {
        val fields = try {
            Json.parseToJsonElement(manifestJson).jsonObject
        } catch (e: SerializationException) {
            throw UpdateFormatException("The update manifest is not JSON", e)
        } catch (e: IllegalArgumentException) {
            throw UpdateFormatException("The update manifest is not an object", e)
        }
        fun missing(name: String): Nothing = throw UpdateFormatException("The update manifest has no valid $name")

        val versionCode = fields.primitive("versionCode")?.longOrNull?.takeIf { it > 0 } ?: missing("versionCode")
        val versionName = fields.string("versionName")?.takeIf { it.isNotBlank() } ?: missing("versionName")
        val minSdk = fields.primitive("minSdk")?.intOrNull?.takeIf { it > 0 } ?: missing("minSdk")
        val apk = fields.string("apk")?.takeIf { it.endsWith(".apk") && '/' !in it } ?: missing("apk")
        val sha256 = fields.string("sha256")?.lowercase()?.takeIf { SHA256.matches(it) } ?: missing("sha256")
        val size = fields.primitive("size")?.longOrNull?.takeIf { it > 0 } ?: missing("size")
        return UpdateManifest(versionCode, versionName, minSdk, apk, sha256, size)
    }

    private fun JsonObject.primitive(name: String): JsonPrimitive? = this[name] as? JsonPrimitive

    private fun JsonObject.string(name: String): String? = primitive(name)?.takeIf { it.isString }?.contentOrNull

    private fun JsonObject.boolean(name: String): Boolean? = primitive(name)?.takeIf { !it.isString }?.booleanOrNull
}
