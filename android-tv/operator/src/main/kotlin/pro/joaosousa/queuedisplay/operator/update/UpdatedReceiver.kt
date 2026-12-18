package pro.joaosousa.queuedisplay.operator.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import pro.joaosousa.queuedisplay.operator.OperatorActivity

/**
 * Reopens the app after Android replaced it with a new version, so an update doesn't leave the box
 * on its launcher. Android 10 and newer only allow this start when the app holds
 * `SYSTEM_ALERT_WINDOW`, granted once per box at cutover (docs/operator/DEPLOY.md); without it the
 * start is dropped and the operator opens the app again.
 */
class UpdatedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val launch = Intent(context, OperatorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(launch) }
            .onFailure { Log.w(TAG, "Could not reopen the app after the update", it) }
    }

    private companion object {
        const val TAG = "QueueOperator"
    }
}
