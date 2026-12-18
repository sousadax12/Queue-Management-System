package pro.joaosousa.queuedisplay.update

import java.io.File

/** Hands a downloaded APK to Android. Tests replace it with a fake. */
interface ApkInstaller {

    /**
     * Why this box would ask for a confirmation before installing an update, or null when it can
     * install silently. An unattended app checks this before it downloads anything.
     */
    fun silentInstallBlocker(): String?

    /**
     * Installs [apk] over the running app and suspends until Android reports the outcome. When the
     * install succeeds Android stops the app, so [InstallResult.Installed] is rarely seen.
     */
    suspend fun install(apk: File): InstallResult
}

sealed interface InstallResult {
    data object Installed : InstallResult

    /** Refused by Android or by the person at the box; [reason] is for the log. */
    data class Failed(val reason: String) : InstallResult
}
