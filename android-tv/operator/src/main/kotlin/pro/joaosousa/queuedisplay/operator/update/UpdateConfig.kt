package pro.joaosousa.queuedisplay.operator.update

import java.io.File

/** What the updater needs to know about this build and this box. */
data class UpdateConfig(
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
) {
    val enabled: Boolean get() = feedUrl.isNotBlank()

    /** Release builds only ever fetch over HTTPS. */
    fun allows(url: String): Boolean = url.startsWith("https://") || (allowCleartext && url.startsWith("http://"))
}

/** A monotonic clock, for spacing the checks out. */
fun interface UpdateClock {
    fun elapsedMillis(): Long
}
