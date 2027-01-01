package pro.joaosousa.queuedisplay.operator.pairing

import dagger.Module
import dagger.Provides
import dagger.hilt.components.SingletonComponent
import dagger.hilt.testing.TestInstallIn
import javax.inject.Singleton
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onStart
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState

/** A pairing backend the test drives: the box identity, what the box shows, and the claim and account banner of each device doc. */
class FakeOperatorPairing : OperatorPairing {
    val shown = MutableStateFlow<PairingState>(PairingState.ShowingCode("K7M3QX"))
    private val claims = mutableMapOf<String, MutableStateFlow<BoxClaim?>>()
    private val notices = mutableMapOf<String, MutableStateFlow<String?>>()

    /** The uid [restore] finds, as a previous run left it. */
    var box: String? = null

    /** Thrown by [restore] instead of answering. */
    var restoreFailure: Exception? = null

    /** How many times a pairing run was started: it must stop while the form is not on screen. */
    var runs = 0
        private set
    var runningNow = 0
        private set

    fun claimOf(uid: String): MutableStateFlow<BoxClaim?> = claims.getOrPut(uid) { MutableStateFlow(null) }

    fun noticeOf(uid: String): MutableStateFlow<String?> = notices.getOrPut(uid) { MutableStateFlow(null) }

    override suspend fun restore(): String? {
        restoreFailure?.let { throw it }
        return box
    }

    override fun run(renew: Flow<Unit>): Flow<PairingState> = shown
        .onStart {
            runs++
            runningNow++
        }
        .onCompletion { runningNow-- }

    override fun claim(uid: String): Flow<BoxClaim?> = claimOf(uid)

    override fun accountNotice(uid: String): Flow<String?> = noticeOf(uid)
}

@Module
@TestInstallIn(components = [SingletonComponent::class], replaces = [OperatorPairingModule::class])
object FakeOperatorPairingModule {
    @Provides
    @Singleton
    fun fake(): FakeOperatorPairing = FakeOperatorPairing()

    @Provides
    fun pairing(fake: FakeOperatorPairing): OperatorPairing = fake
}
