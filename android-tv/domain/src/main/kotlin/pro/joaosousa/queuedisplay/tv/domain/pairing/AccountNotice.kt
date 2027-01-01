package pro.joaosousa.queuedisplay.tv.domain.pairing

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.transformLatest
import pro.joaosousa.queuedisplay.tv.domain.model.Device

/**
 * The banner a box shows once a phone has paired it: the account's name while `identifyUntil` is in the
 * future. media-api writes both at the claim, so whoever set the box up sees if a stranger's account took it.
 */
object AccountNotice {
    /**
     * media-api's `IDENTIFY_MS`, and the longest the banner stays up: a box whose clock is behind the
     * server's would otherwise keep it for as long as it is behind.
     */
    const val MAX_MILLIS = 60_000L

    /**
     * The account name while the banner is up, else null. [serverNow] is the server's clock in epoch
     * milliseconds, because `identifyUntil` is a server time.
     */
    @OptIn(ExperimentalCoroutinesApi::class)
    fun of(device: Flow<Device?>, serverNow: () -> Long): Flow<String?> = device
        .map { d -> d?.accountName?.let { name -> d.identifyUntilEpochMillis?.let { Shown(name, it) } } }
        // A heartbeat re-emits the same device; only a new claim restarts the banner.
        .distinctUntilChanged()
        .transformLatest { shown ->
            val left = shown?.let { minOf(it.untilEpochMillis - serverNow(), MAX_MILLIS) } ?: 0L
            if (shown == null || left <= 0) {
                emit(null)
            } else {
                emit(shown.accountName)
                delay(left)
                emit(null)
            }
        }
        .distinctUntilChanged()

    private data class Shown(val accountName: String, val untilEpochMillis: Long)
}
