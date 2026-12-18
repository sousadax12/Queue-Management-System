package pro.joaosousa.queuedisplay.update

import java.io.File
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

/** What the updater is doing. The operator app shows it; the TV display carries on displaying. */
sealed interface UpdateState {
    data object Idle : UpdateState

    /** [percent] is 0..100. */
    data class Downloading(val versionName: String, val percent: Int) : UpdateState

    data class Installing(val versionName: String) : UpdateState
}

/** How one run of the updater ended, for the log. */
sealed interface UpdateOutcome {
    /** No feed configured: a debug build. */
    data object Disabled : UpdateOutcome

    /** Checked recently, or another run is in progress. */
    data object Skipped : UpdateOutcome

    data object UpToDate : UpdateOutcome

    data class CheckFailed(val reason: String) : UpdateOutcome

    data class DownloadFailed(val versionName: String, val reason: String) : UpdateOutcome

    data class InstallFailed(val versionName: String, val reason: String) : UpdateOutcome

    data class Installed(val versionName: String) : UpdateOutcome
}

/**
 * The self-updater (docs/operator/DEPLOY.md, "Remote updates"): it asks GitHub for the newest
 * release, and if that holds a newer build of this app than the running one it downloads the APK,
 * checks its SHA-256 against the release's manifest and hands it to Android, which only accepts an
 * APK signed with the key of the installed app.
 *
 * Nothing here blocks the app: a failed check, download or install is logged and the app carries
 * on with the build it has. The apps call [checkIfDue] as often as they like (the operator app each
 * time it comes to the front, the TV display every few minutes): a check runs at the first call,
 * then [RECHECK_MILLIS] after the last one, or [RETRY_MILLIS] after it when that one failed on the
 * network (a box started before its Wi-Fi was up).
 *
 * An [unattended][UpdateConfig.unattended] app downloads nothing while the box would ask someone
 * to confirm the install: nobody is there to answer, and the dialog would cover the display.
 */
@Singleton
class AppUpdater @Inject constructor(
    private val config: UpdateConfig,
    private val finder: UpdateFinder,
    private val transport: UpdateTransport,
    private val installer: ApkInstaller,
    private val clock: UpdateClock,
) {

    private val _state = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state: StateFlow<UpdateState> = _state.asStateFlow()

    private val running = Mutex()
    private var nextRunAt: Long? = null

    /** Checks and, when there is a newer release, installs it. Does nothing if the last check is too recent. */
    suspend fun checkIfDue(): UpdateOutcome {
        if (!config.enabled) return UpdateOutcome.Disabled
        if (!running.tryLock()) return UpdateOutcome.Skipped
        try {
            nextRunAt?.let { if (clock.elapsedMillis() < it) return UpdateOutcome.Skipped }
            val outcome = run()
            val failedOnTheNetwork = outcome is UpdateOutcome.CheckFailed || outcome is UpdateOutcome.DownloadFailed
            nextRunAt = clock.elapsedMillis() + if (failedOnTheNetwork) RETRY_MILLIS else RECHECK_MILLIS
            return outcome
        } finally {
            running.unlock()
        }
    }

    private suspend fun run(): UpdateOutcome {
        val update = try {
            finder.find() ?: return UpdateOutcome.UpToDate
        } catch (e: IOException) {
            return UpdateOutcome.CheckFailed(e.toString())
        } catch (e: UpdateFormatException) {
            return UpdateOutcome.CheckFailed(e.toString())
        }

        if (config.unattended) {
            installer.silentInstallBlocker()?.let { return UpdateOutcome.InstallFailed(update.versionName, it) }
        }

        var installed = false
        try {
            _state.value = UpdateState.Downloading(update.versionName, 0)
            val apk = try {
                download(update)
            } catch (e: IOException) {
                return UpdateOutcome.DownloadFailed(update.versionName, e.toString())
            }

            _state.value = UpdateState.Installing(update.versionName)
            return when (val result = installer.install(apk)) {
                InstallResult.Installed -> {
                    installed = true
                    UpdateOutcome.Installed(update.versionName)
                }
                is InstallResult.Failed -> UpdateOutcome.InstallFailed(update.versionName, result.reason)
            }
        } finally {
            // After a successful install Android is about to stop the app: an update screen stays up.
            if (!installed) _state.value = UpdateState.Idle
        }
    }

    /** The verified APK of [update]: the copy kept from an earlier attempt, or a fresh download. */
    private suspend fun download(update: AvailableUpdate): File {
        val dir = config.downloadDir
        val apk = File(dir, "${config.artifact}-${update.versionCode}.apk")
        val partial = File(dir, "${config.artifact}-${update.versionCode}.apk.part")
        withContext(Dispatchers.IO) {
            dir.mkdirs()
            dir.listFiles()?.filter { it != apk }?.forEach { it.delete() }
        }
        if (withContext(Dispatchers.IO) { apk.isFile && apk.sha256() == update.sha256 }) return apk

        val sha256 = transport.download(update.apkUrl, partial, maxBytes = update.size) { bytes ->
            val percent = (bytes * 100 / update.size).toInt().coerceIn(0, 100)
            _state.value = UpdateState.Downloading(update.versionName, percent)
        }
        withContext(Dispatchers.IO) {
            if (sha256 != update.sha256) {
                partial.delete()
                throw IOException("The download's SHA-256 is $sha256, the release says ${update.sha256}")
            }
            apk.delete()
            if (!partial.renameTo(apk)) throw IOException("Could not move the download to ${apk.name}")
        }
        return apk
    }

    companion object {
        const val RECHECK_MILLIS = 6 * 60 * 60 * 1000L
        const val RETRY_MILLIS = 15 * 60 * 1000L
    }
}
