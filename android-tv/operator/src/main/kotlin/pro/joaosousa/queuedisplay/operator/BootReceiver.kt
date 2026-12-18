package pro.joaosousa.queuedisplay.operator

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Opens the operator app when the box finishes booting, so a counter is ready after a power cut
 * without anyone picking the app from the launcher.
 *
 * Android 10+ only lets a receiver start an activity if the app may draw over other apps. TV
 * settings hide that toggle, so grant it once per box:
 * `adb shell appops set pro.joaosousa.queue_management_system SYSTEM_ALERT_WINDOW allow`.
 * Without it the start is dropped and the box stays on its launcher.
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in BOOT_ACTIONS) return
        context.startActivity(
            Intent(context, OperatorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    companion object {
        /** Some boxes "quick boot" from standby and send their own action, not `BOOT_COMPLETED`. */
        const val ACTION_QUICKBOOT_POWERON = "android.intent.action.QUICKBOOT_POWERON"

        val BOOT_ACTIONS = setOf(Intent.ACTION_BOOT_COMPLETED, ACTION_QUICKBOOT_POWERON)
    }
}
