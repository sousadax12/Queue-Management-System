package pro.joaosousa.queuedisplay.tv.domain.pairing

/** What a box that is waiting to be paired shows. */
sealed interface PairingState {
    data object Starting : PairingState

    data class ShowingCode(val code: String) : PairingState

    /** No code could be made (rules not deployed, offline, ...). It tries again by itself. */
    data class Retrying(val retryInMillis: Long) : PairingState

    /** Two hours without a pairing: the box stopped rotating codes until someone presses OK. */
    data object Stalled : PairingState

    /** `devices/{uid}` gained a site. [orgId] is read for the operator app; the display ignores it. */
    data class Paired(val uid: String, val orgId: String?, val siteId: String) : PairingState
}
