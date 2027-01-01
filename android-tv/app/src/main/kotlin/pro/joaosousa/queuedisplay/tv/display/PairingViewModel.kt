package pro.joaosousa.queuedisplay.tv.display

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingSession
import pro.joaosousa.queuedisplay.tv.device.DeviceFacts
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState

/** Runs the pairing only while the unclaimed screen is on display. */
@HiltViewModel
class PairingViewModel @Inject constructor(
    session: PairingSession,
    facts: DeviceFacts,
) : ViewModel() {

    private val renewals = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    // No grace period and no replay: leaving the screen ends the session, and the next one starts from
    // Starting, never from the last session's Paired.
    val state: StateFlow<PairingState> = session.run(facts.info(), facts::freeBytes, renewals)
        .stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(stopTimeoutMillis = 0, replayExpirationMillis = 0),
            PairingState.Starting,
        )

    fun renew() {
        renewals.tryEmit(Unit)
    }
}
