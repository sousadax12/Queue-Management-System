package pro.joaosousa.queuedisplay.tv.data.pairing

import android.os.SystemClock
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.security.SecureRandom
import kotlin.random.Random
import kotlin.random.asKotlinRandom

/** Pairing's seams. Tests replace this module with a fake gateway and clock. */
@Module
@InstallIn(SingletonComponent::class)
abstract class PairingModule {

    @Binds
    abstract fun gateway(impl: FirestorePairingGateway): PairingGateway

    companion object {
        @Provides
        fun clock(): PairingClock = object : PairingClock {
            override fun elapsedMillis(): Long = SystemClock.elapsedRealtime()
        }

        /** Codes are the only thing keeping a stranger from pairing a box first: not `Random.Default`. */
        @Provides
        fun random(): Random = SecureRandom().asKotlinRandom()
    }
}
