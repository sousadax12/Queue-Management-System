package pro.joaosousa.queuedisplay.tv

import dagger.Module
import dagger.Provides
import dagger.hilt.components.SingletonComponent
import dagger.hilt.testing.TestInstallIn
import kotlin.random.Random
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingClock
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingGateway
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingModule

/** A pairing backend that accepts every code: tests read what was created and can claim the box. */
object FakePairingGateway : PairingGateway {
    val createdCodes = mutableListOf<String>()
    val claim = MutableStateFlow<BoxClaim?>(null)

    fun reset() {
        createdCodes.clear()
        claim.value = null
    }

    override suspend fun stampServerTime(uid: String): Long = System.currentTimeMillis()

    override suspend fun create(uid: String, code: String, expiresAtMillis: Long) {
        createdCodes += code
    }

    override suspend fun delete(code: String) = Unit

    override fun claim(uid: String): Flow<BoxClaim?> = claim
}

@Module
@TestInstallIn(components = [SingletonComponent::class], replaces = [PairingModule::class])
object FakePairingModule {
    @Provides
    fun gateway(): PairingGateway = FakePairingGateway

    @Provides
    fun clock(): PairingClock = object : PairingClock {
        override fun elapsedMillis(): Long = System.nanoTime() / 1_000_000
    }

    @Provides
    fun random(): Random = Random(3)
}
