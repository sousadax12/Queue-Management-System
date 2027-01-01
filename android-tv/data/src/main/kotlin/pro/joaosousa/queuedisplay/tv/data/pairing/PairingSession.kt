package pro.joaosousa.queuedisplay.tv.data.pairing

import javax.inject.Inject
import kotlin.coroutines.cancellation.CancellationException
import kotlin.random.Random
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.ProducerScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.retryWhen
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import pro.joaosousa.queuedisplay.tv.domain.model.DeviceInfo
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingCode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.domain.repository.DeviceRepository

/**
 * How a box gets paired (TV design, "Auth and rules: what pairing needs", C4): it signs in
 * anonymously, makes sure `devices/{uid}` exists, learns the server's clock, then shows a code
 * it created in `pairingCodes/{code}` until `devices/{uid}` gains a site.
 *
 * - **Collision.** The rules deny the create of an existing code, and a denial is all the box
 *   hears, so PERMISSION_DENIED means "try another code". After [MAX_ATTEMPTS] denials in a row it
 *   waits [BACKOFF_MILLIS] (the rules may not be deployed, or the doc shape is wrong) and starts again.
 * - **Rotation.** A new code every [ROTATE_MILLIS], measured on the monotonic clock from the confirmed
 *   create, so the code on screen is always younger than the portal's 15 minutes.
 * - **Stalling.** After [WINDOW_MILLIS] unpaired the box stops writing codes (a box nobody pairs would
 *   spend about 100 writes a day for ever) and shows [PairingState.Stalled] until [run]'s `renew` fires.
 * - **expiresAt** is only for Firestore's TTL clean-up: the server's clock, as learned at start-up,
 *   plus an hour, so a box whose own clock is hours behind never writes a code that TTL removes early.
 */
class PairingSession @Inject constructor(
    private val devices: DeviceRepository,
    private val gateway: PairingGateway,
    private val clock: PairingClock,
    private val random: Random,
    private val serverClock: ServerClock,
) {
    /**
     * The states of one pairing, ending with [PairingState.Paired] when `devices/{uid}` gains a site.
     * [renew] is collected only while stalled. Cancelling the collection stops everything.
     */
    fun run(info: DeviceInfo, freeBytes: () -> Long, renew: Flow<Unit>): Flow<PairingState> = channelFlow {
        send(PairingState.Starting)
        val uid = untilItWorks { devices.signIn() }
        untilItWorks { devices.registerIfMissing(uid, info, freeBytes()) }
        // server time = monotonic reading + offset, immune to the box's wall clock changing later.
        val serverClockOffset = untilItWorks {
            val before = clock.elapsedMillis()
            val server = gateway.stampServerTime(uid)
            val after = clock.elapsedMillis()
            server - (before + after) / 2
        }
        serverClock.learn(serverClockOffset)

        val lastCode = LastCode()
        val rotation = launch { rotate(uid, serverClockOffset, renew, lastCode) }
        val claim = gateway.claim(uid)
            .retryWhen { cause, _ ->
                if (cause is CancellationException) return@retryWhen false
                delay(RETRY_MILLIS)
                true
            }
            .filterNotNull()
            .first()
        rotation.cancelAndJoin()
        // A code the phone claimed is already gone: PERMISSION_DENIED on this delete counts as done.
        lastCode.value?.let { runCatching { gateway.delete(it) } }
        send(PairingState.Paired(uid, claim.orgId, claim.siteId))
    }

    private class LastCode {
        var value: String? = null
    }

    private suspend fun ProducerScope<PairingState>.rotate(
        uid: String,
        serverClockOffset: Long,
        renew: Flow<Unit>,
        lastCode: LastCode,
    ) {
        var windowStart = clock.elapsedMillis()
        while (true) {
            val windowEnd = windowStart + WINDOW_MILLIS
            val code = newCode(uid, serverClockOffset, windowEnd)
            if (code != null) {
                lastCode.value = code
                send(PairingState.ShowingCode(code))
                val createdAt = clock.elapsedMillis()
                sleepUntil(minOf(createdAt + ROTATE_MILLIS, windowEnd))
            }
            if (clock.elapsedMillis() >= windowEnd) {
                send(PairingState.Stalled)
                renew.first()
                windowStart = clock.elapsedMillis()
            }
        }
    }

    /** A code the server accepted, or null once the window is over before one could be made. */
    private suspend fun ProducerScope<PairingState>.newCode(uid: String, serverClockOffset: Long, windowEnd: Long): String? {
        while (clock.elapsedMillis() < windowEnd) {
            attempts@ for (attempt in 1..MAX_ATTEMPTS) {
                val code = PairingCode.generate(random)
                val expiresAt = clock.elapsedMillis() + serverClockOffset + EXPIRES_AFTER_MILLIS
                when (create(uid, code, expiresAt)) {
                    Created.Yes -> return code
                    Created.Collision -> Unit
                    // Offline or the like: another code won't help, so wait out the back-off.
                    Created.Failed -> break@attempts
                }
            }
            send(PairingState.Retrying(BACKOFF_MILLIS))
            sleepUntil(minOf(clock.elapsedMillis() + BACKOFF_MILLIS, windowEnd))
        }
        return null
    }

    private enum class Created { Yes, Collision, Failed }

    private suspend fun create(uid: String, code: String, expiresAtMillis: Long): Created = try {
        // Offline, a Firestore write waits for the network for ever; don't wait with it.
        val done = withTimeoutOrNull(CREATE_TIMEOUT_MILLIS) { gateway.create(uid, code, expiresAtMillis) }
        if (done == null) Created.Failed else Created.Yes
    } catch (_: PairingCodeDeniedException) {
        Created.Collision
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        Created.Failed
    }

    private suspend fun sleepUntil(elapsedMillis: Long) {
        while (true) {
            val left = elapsedMillis - clock.elapsedMillis()
            if (left <= 0) return
            delay(left)
        }
    }

    private suspend fun <T> ProducerScope<PairingState>.untilItWorks(block: suspend () -> T): T {
        while (true) {
            try {
                return block()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                send(PairingState.Retrying(RETRY_MILLIS))
                delay(RETRY_MILLIS)
            }
        }
    }

    companion object {
        const val MAX_ATTEMPTS = 5
        const val BACKOFF_MILLIS = 60_000L
        const val ROTATE_MILLIS = 14 * 60_000L
        const val WINDOW_MILLIS = 2 * 60 * 60_000L
        const val EXPIRES_AFTER_MILLIS = 60 * 60_000L
        const val CREATE_TIMEOUT_MILLIS = 15_000L
        const val RETRY_MILLIS = 10_000L
    }
}
