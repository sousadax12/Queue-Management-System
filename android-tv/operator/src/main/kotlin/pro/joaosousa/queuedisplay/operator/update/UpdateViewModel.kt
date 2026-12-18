package pro.joaosousa.queuedisplay.operator.update

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import pro.joaosousa.queuedisplay.update.AppUpdater
import pro.joaosousa.queuedisplay.update.UpdateOutcome
import pro.joaosousa.queuedisplay.update.UpdateState

/** Runs the self-updater when the app comes to the front, and tells the screen when it takes over. */
@HiltViewModel
class UpdateViewModel @Inject constructor(private val updater: AppUpdater) : ViewModel() {

    val state: StateFlow<UpdateState> = updater.state

    fun checkIfDue() {
        viewModelScope.launch {
            when (val outcome = updater.checkIfDue()) {
                UpdateOutcome.Disabled, UpdateOutcome.Skipped -> Unit
                else -> Log.i(TAG, "Update check: $outcome")
            }
        }
    }

    private companion object {
        const val TAG = "QueueOperator"
    }
}
