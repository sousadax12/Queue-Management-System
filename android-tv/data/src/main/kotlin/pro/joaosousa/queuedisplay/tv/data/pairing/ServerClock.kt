package pro.joaosousa.queuedisplay.tv.data.pairing

import javax.inject.Inject
import javax.inject.Singleton

/**
 * The server's clock as the last pairing session learned it, else the box's own. Server times such as
 * `identifyUntil` are judged by it, so a box that booted with a wrong clock still gets them right.
 */
@Singleton
class ServerClock @Inject constructor(private val clock: PairingClock) {
    @Volatile
    private var offsetMillis: Long? = null

    /** From now on, the server's time is [PairingClock.elapsedMillis] plus [offsetMillis]. */
    fun learn(offsetMillis: Long) {
        this.offsetMillis = offsetMillis
    }

    fun nowMillis(): Long = offsetMillis?.let { clock.elapsedMillis() + it } ?: System.currentTimeMillis()
}
