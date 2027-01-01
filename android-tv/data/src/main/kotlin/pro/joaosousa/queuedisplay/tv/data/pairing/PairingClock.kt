package pro.joaosousa.queuedisplay.tv.data.pairing

/**
 * The pairing session's time. Both readings are used so that neither a wrong wall clock (cheap boxes
 * boot hours off until NTP) nor a sleeping CPU can stretch a code's life.
 */
interface PairingClock {
    /** Monotonic milliseconds (`elapsedRealtime`): rotation and the 2 h window are measured on it. */
    fun elapsedMillis(): Long
}
