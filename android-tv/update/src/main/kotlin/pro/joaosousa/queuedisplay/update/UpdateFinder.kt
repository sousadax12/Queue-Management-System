package pro.joaosousa.queuedisplay.update

import java.io.IOException
import javax.inject.Inject

/** Asks the release feed whether a newer build than the running one is published. */
class UpdateFinder @Inject constructor(
    private val config: UpdateConfig,
    private val transport: UpdateTransport,
) {

    /**
     * The update to install, or null when this box is up to date or can't run the newest build.
     *
     * @throws IOException on a network failure.
     * @throws UpdateFormatException when the feed or the manifest is malformed.
     */
    suspend fun find(): AvailableUpdate? {
        val release = ReleaseFeed.newestStable(transport.getText(config.feedUrl, MAX_FEED_BYTES), config.manifestAsset) ?: return null
        if (!config.allows(release.manifestUrl)) throw UpdateFormatException("The manifest of ${release.tag} is not on HTTPS")

        val manifest = ReleaseFeed.parseManifest(transport.getText(release.manifestUrl, MAX_MANIFEST_BYTES))
        if (manifest.versionCode <= config.versionCode) return null
        // A later release may drop old Android versions: such a box stays on its last build.
        if (manifest.minSdk > config.sdkInt) return null
        if (manifest.size > MAX_APK_BYTES) throw UpdateFormatException("${release.tag} declares an APK of ${manifest.size} bytes")

        val apkUrl = release.assets[manifest.apk]
            ?: throw UpdateFormatException("${release.tag} has no asset named ${manifest.apk}")
        if (!config.allows(apkUrl)) throw UpdateFormatException("The APK of ${release.tag} is not on HTTPS")
        return AvailableUpdate(manifest.versionCode, manifest.versionName, apkUrl, manifest.sha256, manifest.size)
    }

    companion object {
        /** A page of 50 releases is about 250 KB. */
        const val MAX_FEED_BYTES = 4 * 1024 * 1024
        const val MAX_MANIFEST_BYTES = 64 * 1024

        /** A release APK is about 15 MB. */
        const val MAX_APK_BYTES = 300L * 1024 * 1024
    }
}
