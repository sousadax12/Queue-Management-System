package pro.joaosousa.queuedisplay.tv.data.pairing

import kotlinx.coroutines.flow.Flow

/** The box's own claim, as `devices/{uid}` shows it once a phone has paired it. */
data class BoxClaim(val orgId: String?, val siteId: String)

/** Firestore refused the create of `pairingCodes/{code}` with PERMISSION_DENIED. */
class PairingCodeDeniedException(val code: String, cause: Throwable? = null) :
    Exception("creating pairing code $code was denied", cause)

/** What the pairing session needs from Firestore, behind a seam so it runs on a fake clock. */
interface PairingGateway {
    /**
     * Writes `devices/{uid}.lastSeenAt = serverTimestamp()` and returns the server's value in epoch
     * milliseconds. This is the start-up heartbeat of the design: it gives the box the server's
     * clock without a write of its own beyond the heartbeat budget.
     */
    suspend fun stampServerTime(uid: String): Long

    /**
     * Creates `pairingCodes/{code}` = `{uid, createdAt: serverTimestamp(), expiresAt}`. The rules
     * answer a code that already exists, like any other refusal, with PERMISSION_DENIED, which
     * surfaces as [PairingCodeDeniedException].
     */
    suspend fun create(uid: String, code: String, expiresAtMillis: Long)

    /** Deletes the box's own code. Denied once the server has claimed (and deleted) it. */
    suspend fun delete(code: String)

    /** The device doc's claim, live: null while it has no site. */
    fun claim(uid: String): Flow<BoxClaim?>
}
