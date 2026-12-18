package pro.joaosousa.queuedisplay.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.core.content.pm.PackageInfoCompat
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.IOException
import javax.inject.Inject
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/**
 * [ApkInstaller] over Android's `PackageInstaller` session API.
 *
 * On Android 12 and newer the install is silent: an app may update itself without a prompt when it
 * declares `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, is allowed to install unknown apps, and the new
 * APK targets a recent API level. On older boxes, or when a condition isn't met, Android answers
 * `STATUS_PENDING_USER_ACTION`. An attended app then opens the system's confirmation dialog, which
 * the operator accepts with the remote. An [unattended][UpdateConfig.unattended] app gives the
 * install up instead: it never puts a dialog over the display.
 *
 * Android itself refuses an APK that isn't signed with the installed app's key or that has a lower
 * `versionCode`. The package name and version are also checked here first, so a wrong file fails
 * without a dialog.
 */
class PackageInstallerApkInstaller @Inject constructor(
    @ApplicationContext private val context: Context,
    private val config: UpdateConfig,
) : ApkInstaller {

    override fun silentInstallBlocker(): String? = when {
        config.sdkInt < Build.VERSION_CODES.S -> "Android ${Build.VERSION.RELEASE} asks for a confirmation on every install (silent from Android 12)"
        !context.packageManager.canRequestPackageInstalls() ->
            "this app is not allowed to install updates: grant REQUEST_INSTALL_PACKAGES (docs/operator/DEPLOY.md)"
        else -> null
    }

    override suspend fun install(apk: File): InstallResult {
        rejection(apk)?.let { return InstallResult.Failed(it) }
        return try {
            commit(apk)
        } catch (e: IOException) {
            InstallResult.Failed(e.toString())
        } catch (e: SecurityException) {
            InstallResult.Failed(e.toString())
        }
    }

    /** Why [apk] is not an update of this app, or null when it is. */
    private fun rejection(apk: File): String? {
        val info = context.packageManager.getPackageArchiveInfo(apk.path, 0) ?: return "${apk.name} is not an APK"
        if (info.packageName != context.packageName) return "${apk.name} is ${info.packageName}, not this app"
        val versionCode = PackageInfoCompat.getLongVersionCode(info)
        if (versionCode <= config.versionCode) return "${apk.name} is version $versionCode, not newer than ${config.versionCode}"
        return null
    }

    /**
     * Android only installs silently once the box has been up for about 30 seconds (its
     * silent-update throttle counts from boot): on an Android 14 emulator an install at 28 s of
     * uptime got the confirmation dialog and one at 35 s did not. A box that opens the app straight
     * after starting waits here instead.
     */
    private suspend fun awaitSilentInstalls() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val wait = SILENT_INSTALL_MIN_UPTIME_MILLIS - SystemClock.uptimeMillis()
        if (wait > 0) delay(wait)
    }

    private suspend fun commit(apk: File): InstallResult {
        awaitSilentInstalls()
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val sessionId = withContext(Dispatchers.IO) { installer.createSession(params) }
        val action = "${context.packageName}.update.INSTALL_STATUS.$sessionId"

        return suspendCancellableCoroutine { continuation ->
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(receiverContext: Context, intent: Intent) {
                    when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                        // Not final: Android wants the person at the box to confirm. Another status follows.
                        PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                            if (config.unattended) {
                                runCatching { installer.abandonSession(sessionId) }
                                finish(InstallResult.Failed("Android asked for a confirmation, and nobody is at this box to give it"))
                                return
                            }
                            val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                            val shown = confirm != null && runCatching {
                                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }.isSuccess
                            if (!shown) {
                                runCatching { installer.abandonSession(sessionId) }
                                finish(InstallResult.Failed("Android asked for confirmation, and the dialog could not be shown"))
                            }
                        }
                        PackageInstaller.STATUS_SUCCESS -> finish(InstallResult.Installed)
                        else -> {
                            val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                            finish(InstallResult.Failed("Install status $status: $message"))
                        }
                    }
                }

                private fun finish(result: InstallResult) {
                    runCatching { context.unregisterReceiver(this) }
                    if (continuation.isActive) continuation.resume(result)
                }
            }
            ContextCompat.registerReceiver(context, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
            continuation.invokeOnCancellation {
                runCatching { context.unregisterReceiver(receiver) }
                runCatching { installer.abandonSession(sessionId) }
            }

            try {
                installer.openSession(sessionId).use { session ->
                    session.openWrite(apk.name, 0, apk.length()).use { out ->
                        apk.inputStream().use { it.copyTo(out) }
                        session.fsync(out)
                    }
                    // Mutable, because Android adds the status extras; the package keeps it inside this app.
                    val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
                    val statusIntent = PendingIntent.getBroadcast(
                        context,
                        sessionId,
                        Intent(action).setPackage(context.packageName),
                        PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                    )
                    session.commit(statusIntent.intentSender)
                }
            } catch (e: Exception) {
                runCatching { context.unregisterReceiver(receiver) }
                runCatching { installer.abandonSession(sessionId) }
                if (continuation.isActive) continuation.resume(InstallResult.Failed(e.toString()))
            }
        }
    }

    private companion object {
        /** Android's throttle is 30 s; a little more, so the check and this clock can't disagree. */
        const val SILENT_INSTALL_MIN_UPTIME_MILLIS = 35_000L
    }
}
