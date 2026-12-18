package pro.joaosousa.queuedisplay.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Reopens the app after Android replaced it with a new version, so an update doesn't leave the box
 * on its launcher. Android 10 and newer only allow this start when the app holds
 * `SYSTEM_ALERT_WINDOW`, granted once per box (docs/operator/DEPLOY.md); without it the start is
 * dropped and the app stays closed until someone opens it.
 */
class UpdatedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val packages = context.packageManager
        val launch = packages.getLeanbackLaunchIntentForPackage(context.packageName)
            ?: packages.getLaunchIntentForPackage(context.packageName)
        if (launch == null) {
            Log.w(TAG, "No launcher activity to reopen after the update")
            return
        }
        runCatching { context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onFailure { Log.w(TAG, "Could not reopen the app after the update", it) }
    }

    private companion object {
        const val TAG = "QueueUpdate"
    }
}
