package pro.joaosousa.queuedisplay.operator

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import pro.joaosousa.queuedisplay.operator.pairing.OperatorPairing
import pro.joaosousa.queuedisplay.operator.session.OperatorSession
import pro.joaosousa.queuedisplay.operator.session.SessionState
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState

@OptIn(ExperimentalCoroutinesApi::class)
@HiltViewModel
class OperatorViewModel @Inject constructor(
    private val session: OperatorSession,
    pairing: OperatorPairing,
) : ViewModel() {

    val state: StateFlow<SessionState> = session.state

    private val renewals = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    /**
     * The pairing code beside the login form. It runs only while the form is the screen: not while
     * an email sign-in is running, and not once signed in or paired.
     */
    val pairing: StateFlow<PairingState> = session.state
        .map { it is SessionState.SignedOut }
        .distinctUntilChanged()
        .flatMapLatest { signedOut -> if (signedOut) pairing.run(renewals) else emptyFlow() }
        .onEach { if (it is PairingState.Paired) session.paired(it.uid, it.orgId, it.siteId) }
        // No grace period and no replay, so each time the form comes back it starts from Starting.
        .stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(stopTimeoutMillis = 0, replayExpirationMillis = 0),
            PairingState.Starting,
        )

    /** The account a phone just paired this box into, while the banner names it. */
    val accountNotice: StateFlow<String?> = session.state
        .map { (it as? SessionState.Ready)?.boxUid }
        .distinctUntilChanged()
        .flatMapLatest { uid -> if (uid != null) pairing.accountNotice(uid) else flowOf(null) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000), null)

    init {
        start()
        // A paired box follows its device doc: unpairing in the portal returns it to the login form.
        viewModelScope.launch {
            session.state
                .map { (it as? SessionState.Ready)?.boxUid }
                .distinctUntilChanged()
                .collectLatest { uid -> if (uid != null) session.followClaim(uid) }
        }
    }

    fun start() {
        viewModelScope.launch { session.start() }
    }

    fun signIn(email: String, password: String) {
        viewModelScope.launch { session.signIn(email, password) }
    }

    fun signOut() {
        viewModelScope.launch { session.signOut() }
    }

    fun acknowledge() = session.acknowledge()

    fun renewPairing() {
        renewals.tryEmit(Unit)
    }
}
