package pro.joaosousa.queuedisplay.operator.session

import javax.inject.Inject
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.dropWhile
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.retryWhen
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import pro.joaosousa.queuedisplay.operator.auth.AuthException
import pro.joaosousa.queuedisplay.operator.auth.AuthUser
import pro.joaosousa.queuedisplay.operator.auth.OperatorAuth
import pro.joaosousa.queuedisplay.operator.pairing.OperatorPairing
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.domain.operator.OperatorScope
import pro.joaosousa.queuedisplay.tv.domain.operator.StaffRole

/**
 * The operator's sign-in session (design F1/F3, "Architecture: Session").
 *
 * - The box has an anonymous identity of its own ([OperatorPairing]), used to pair it from a phone. It is
 *   never a login: unless a phone has paired the box (its `devices/{uid}` has a site), the session is
 *   signed out. A paired box is [SessionState.Ready] with the scope of an operator of its site, until the
 *   portal unpairs it. An email session left by a previous run comes first.
 * - A scope comes only from [OperatorScope.fromClaims], and only for a verified email: the rules
 *   ignore the role of an unverified account.
 * - After an email/password sign-in the ID token is force-refreshed, so claims granted since the
 *   last sign-in are seen.
 * - An account without access is signed out at once. After a sign-in it lands on [SessionState.NoAccess];
 *   at start-up it lands on the login form, as in Flutter.
 */
@Singleton
class OperatorSession @Inject constructor(
    private val auth: OperatorAuth,
    private val pairing: OperatorPairing,
) {
    private val _state = MutableStateFlow<SessionState>(SessionState.Starting)
    val state: StateFlow<SessionState> = _state.asStateFlow()

    private val mutex = Mutex()

    /** Restores the session left by a previous run. */
    suspend fun start() = mutex.withLock {
        _state.value = SessionState.Starting
        val box = try {
            pairing.restore()
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.value = SessionState.StartFailed(e.message ?: e::class.simpleName.orEmpty())
            return@withLock
        }
        // Read after restore(): it moves an anonymous user an earlier version left in the login's Auth.
        val user = auth.currentUser()
        _state.value = when {
            user != null -> try {
                when (val access = accessOf(auth.claims(forceRefresh = false))) {
                    is Access.Granted -> SessionState.Ready(access.scope, user.email)
                    is Access.Denied -> {
                        auth.signOut()
                        SessionState.SignedOut()
                    }
                }
            } catch (e: AuthException) {
                // Keep the session: this is usually a box that booted before its network.
                SessionState.StartFailed(e.message ?: e.code)
            }
            box != null -> try {
                pairing.claim(box).first()?.let { pairedState(box, it) } ?: SessionState.SignedOut()
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                SessionState.StartFailed(e.message ?: e::class.simpleName.orEmpty())
            }
            else -> SessionState.SignedOut()
        }
    }

    /** Signs in with email and password. Ignored while a sign-in is already running. */
    suspend fun signIn(email: String, password: String) {
        if (_state.value == SessionState.SigningIn) return
        mutex.withLock {
            _state.value = SessionState.SigningIn
            _state.value = try {
                val user = auth.signIn(email.trim(), password)
                resolveAfterSignIn(user)
            } catch (e: AuthException) {
                // Sign-in may have succeeded and only the token refresh failed: don't keep a
                // half-checked session around.
                auth.signOut()
                SessionState.SignedOut(LoginFailure.from(e))
            }
        }
    }

    /** A phone paired the box: [orgId] and [siteId] come from its `devices/{uid}`. Ignored unless signed out. */
    suspend fun paired(uid: String, orgId: String?, siteId: String) = mutex.withLock {
        if (_state.value !is SessionState.SignedOut) return@withLock
        pairedState(uid, BoxClaim(orgId, siteId))?.let { _state.value = it }
    }

    /**
     * Follows a paired box's `devices/{uid}` for as long as it is paired: a move to another site changes the
     * scope, and losing the site (Remove in the portal) returns to the login form, which shows a pairing code.
     * Returns when the box is no longer paired as [uid].
     */
    suspend fun followClaim(uid: String) {
        pairing.claim(uid)
            // The first snapshot can be an empty cache read; unpairing is a null after a claim has been seen.
            .dropWhile { it == null }
            .retryWhen { cause, _ ->
                if (cause is CancellationException) return@retryWhen false
                delay(RETRY_MILLIS)
                true
            }
            .collect { claim ->
                mutex.withLock {
                    val current = _state.value as? SessionState.Ready ?: return@collect
                    if (current.boxUid != uid) return@collect
                    _state.value = claim?.let { pairedState(uid, it) } ?: SessionState.SignedOut()
                }
            }
    }

    /** Signs out and returns to the login form. */
    suspend fun signOut() = mutex.withLock {
        auth.signOut()
        _state.value = SessionState.SignedOut()
    }

    /** Dismisses the no-access screen or a login error. */
    fun acknowledge() {
        _state.value = when (val current = _state.value) {
            is SessionState.NoAccess -> SessionState.SignedOut()
            is SessionState.SignedOut -> current.copy(failure = null)
            else -> current
        }
    }

    private fun pairedState(uid: String, claim: BoxClaim): SessionState.Ready? {
        // media-api sets orgId and siteId together; without the org the box can't query its queues.
        val orgId = claim.orgId ?: return null
        return SessionState.Ready(OperatorScope(StaffRole.Operator, orgId, listOf(claim.siteId)), email = null, boxUid = uid)
    }

    private suspend fun resolveAfterSignIn(user: AuthUser): SessionState =
        when (val access = accessOf(auth.claims(forceRefresh = true))) {
            is Access.Granted -> SessionState.Ready(access.scope, user.email)
            is Access.Denied -> {
                auth.signOut()
                SessionState.NoAccess(access.reason)
            }
        }

    private sealed interface Access {
        data class Granted(val scope: OperatorScope) : Access
        data class Denied(val reason: NoAccessReason) : Access
    }

    private fun accessOf(claims: Map<String, Any?>): Access {
        if (claims[EMAIL_VERIFIED] != true) return Access.Denied(NoAccessReason.EmailNotVerified)
        val scope = OperatorScope.fromClaims(claims) ?: return Access.Denied(NoAccessReason.NoOperatorRole)
        return Access.Granted(scope)
    }

    private companion object {
        const val EMAIL_VERIFIED = "email_verified"
        const val RETRY_MILLIS = 10_000L
    }
}
