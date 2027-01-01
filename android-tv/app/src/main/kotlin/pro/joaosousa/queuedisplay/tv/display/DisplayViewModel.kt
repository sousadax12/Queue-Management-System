package pro.joaosousa.queuedisplay.tv.display

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import pro.joaosousa.queuedisplay.tv.data.pairing.ServerClock
import pro.joaosousa.queuedisplay.tv.device.DeviceFacts
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.domain.display.ObserveDisplay
import pro.joaosousa.queuedisplay.tv.domain.pairing.AccountNotice

@HiltViewModel
class DisplayViewModel @Inject constructor(
    observeDisplay: ObserveDisplay,
    facts: DeviceFacts,
    serverClock: ServerClock,
) : ViewModel() {

    val state: StateFlow<DisplayState> = observeDisplay(facts.info(), facts::freeBytes)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), DisplayState.SigningIn)

    /** The account a phone just paired this box into, while the banner names it. */
    val accountNotice: StateFlow<String?> =
        AccountNotice.of(state.map { (it as? DisplayState.Claimed)?.device }, serverClock::nowMillis)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), null)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
