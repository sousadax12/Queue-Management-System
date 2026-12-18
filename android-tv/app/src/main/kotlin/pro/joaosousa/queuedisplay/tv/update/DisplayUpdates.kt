package pro.joaosousa.queuedisplay.tv.update

import android.util.Log
import javax.inject.Inject
import kotlinx.coroutines.delay
import pro.joaosousa.queuedisplay.update.AppUpdater
import pro.joaosousa.queuedisplay.update.UpdateOutcome

/**
 * Keeps a display that runs for weeks up to date (docs/operator/DEPLOY.md, "Remote updates").
 *
 * The display carries on showing while a new release is downloaded and checked. The only thing the
 * site sees is the screen going to the box's launcher for a few seconds while Android swaps the
 * app, after which the app reopens itself. Nothing is shown when a check fails or when the box
 * can't install without a confirmation: the outcome goes to the log, and the display stays on the
 * build it has.
 */
class DisplayUpdates @Inject constructor(private val updater: AppUpdater) {

    /**
     * Runs until cancelled: the display calls it while it is on screen. The updater itself spaces
     * the real checks out (six hours, or fifteen minutes after a network failure); this only wakes
     * it often enough to keep to that.
     */
    suspend fun keepUpToDate(): Nothing {
        while (true) {
            when (val outcome = updater.checkIfDue()) {
                UpdateOutcome.Disabled, UpdateOutcome.Skipped -> Unit
                else -> Log.i(TAG, "Update check: $outcome")
            }
            delay(WAKE_MILLIS)
        }
    }

    companion object {
        const val TAG = "QueueDisplay"
        const val WAKE_MILLIS = 5 * 60 * 1000L
    }
}
