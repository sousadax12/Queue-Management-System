package pro.joaosousa.queuedisplay.update

import java.io.File

/** What the updater needs to know about this app, this build and this box. */
data class UpdateConfig(
    /**
     * The app's name in a release's files: `queue-operator` or `queue-display-tv`. The release
     * workflow attaches `<artifact>-<version>.apk` and `<artifact>-update.json`, so each app only
     * ever sees its own builds in a release that holds both.
     */
    val artifact: String,
    /** GitHub's "list releases" URL for the repo. Blank turns the updater off (debug builds, tests). */
    val feedUrl: String,
    val versionCode: Long,
    val versionName: String,
    /** The box's Android API level. */
    val sdkInt: Int,
    /** Where the downloaded APK is kept until it is installed. */
    val downloadDir: File,
    /** Debug builds only: lets a test feed on the dev machine use plain `http://`. */
    val allowCleartext: Boolean,
    /**
     * True for an app nobody sits in front of (the TV display): it installs an update only when
     * Android can do so without a confirmation dialog, and otherwise stays on the build it has. An
     * attended app (the operator's) shows the dialog instead.
     */
    val unattended: Boolean,
) {
    val enabled: Boolean get() = feedUrl.isNotBlank()

    /** The update manifest's file name on every release. */
    val manifestAsset: String get() = ReleaseFeed.manifestAsset(artifact)

    /** Release builds only ever fetch over HTTPS. */
    fun allows(url: String): Boolean = url.startsWith("https://") || (allowCleartext && url.startsWith("http://"))
}

/** A monotonic clock, for spacing the checks out. */
fun interface UpdateClock {
    fun elapsedMillis(): Long
}
