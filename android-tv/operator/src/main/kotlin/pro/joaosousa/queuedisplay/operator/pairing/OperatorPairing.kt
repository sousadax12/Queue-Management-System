package pro.joaosousa.queuedisplay.operator.pairing

import android.content.Context
import android.os.Build
import android.os.StatFs
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Inject
import kotlin.random.Random
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.tasks.await
import pro.joaosousa.queuedisplay.operator.BuildConfig
import pro.joaosousa.queuedisplay.operator.firebase.BoxIdentity
import pro.joaosousa.queuedisplay.tv.data.mapping.ContractIssueReporter
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.data.pairing.FirestorePairingGateway
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingClock
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingSession
import pro.joaosousa.queuedisplay.tv.data.pairing.ServerClock
import pro.joaosousa.queuedisplay.tv.data.repository.FirestoreDeviceRepository
import pro.joaosousa.queuedisplay.tv.domain.model.DeviceInfo
import pro.joaosousa.queuedisplay.tv.domain.pairing.AccountNotice
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState

/**
 * Pairing as the operator app uses it: an anonymous box identity beside the email login, claimed
 * into a customer's account from a phone. Behind a seam so the session and the screens run in JVM tests.
 */
interface OperatorPairing {
    /**
     * The box identity a previous run left, or null until a pairing run signs one in. Throws when an
     * identity left by an earlier version can't be moved yet (offline with an expired token).
     */
    suspend fun restore(): String?

    /** Shows a code until a phone pairs this box; see [PairingSession.run]. [renew] fires on OK once stalled. */
    fun run(renew: Flow<Unit>): Flow<PairingState>

    /** The claim on `devices/{uid}`, live: null while the box has no site. */
    fun claim(uid: String): Flow<BoxClaim?>

    /** The account the banner names after a phone paired the box as [uid], while it is up; see [AccountNotice]. */
    fun accountNotice(uid: String): Flow<String?>
}

/**
 * [OperatorPairing] on the [BoxIdentity] app, so an email sign-in, a sign-out or a sign-in racing this
 * one's anonymous sign-in never replaces the box's uid, whose `devices/{uid}` and shown code would be
 * left behind.
 */
class FirestoreOperatorPairing @Inject constructor(
    private val login: FirebaseAuth,
    @BoxIdentity private val auth: FirebaseAuth,
    @BoxIdentity db: FirebaseFirestore,
    reporter: ContractIssueReporter,
    clock: PairingClock,
    random: Random,
    private val serverClock: ServerClock,
    @ApplicationContext private val context: Context,
) : OperatorPairing {

    // Built here, not injected: `:data` binds the device repository and the gateway to the login's app.
    private val gateway = FirestorePairingGateway(db)
    private val devices = FirestoreDeviceRepository(auth, db, reporter)
    private val session = PairingSession(devices, gateway, clock, random, serverClock)

    override suspend fun restore(): String? {
        // Releases before the box had an app of its own kept its anonymous user in the login's Auth.
        // Moving it keeps its uid, and with it the box's pairing and device doc. The move is local while
        // its ID token is valid; an expired one is refreshed first, which needs the network.
        login.currentUser?.takeIf { it.isAnonymous }?.let { legacy ->
            if (auth.currentUser == null) auth.updateCurrentUser(legacy).await()
            login.signOut()
        }
        return auth.currentUser?.uid
    }

    override fun run(renew: Flow<Unit>): Flow<PairingState> = session.run(info(), ::freeBytes, renew)

    override fun claim(uid: String): Flow<BoxClaim?> = gateway.claim(uid)

    override fun accountNotice(uid: String): Flow<String?> = AccountNotice.of(devices.device(uid), serverClock::nowMillis)

    // `app: operator` is what makes media-api mark the box `operatorBox` when a phone pairs it, which is
    // what lets the rules accept this box's queue-number writes.
    private fun info(): DeviceInfo {
        val metrics = context.resources.displayMetrics
        return DeviceInfo(
            model = Build.MODEL.orEmpty().ifBlank { "unknown" },
            sdkInt = Build.VERSION.SDK_INT,
            appVersion = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
            appVersionCode = BuildConfig.VERSION_CODE.toLong(),
            decoders = emptyList(),
            maxDisplay = "${maxOf(metrics.widthPixels, metrics.heightPixels)}x${minOf(metrics.widthPixels, metrics.heightPixels)}",
            app = "operator",
        )
    }

    private fun freeBytes(): Long = StatFs(context.filesDir.absolutePath).availableBytes
}

/** The operator's pairing seam. Tests replace this module with a fake. */
@Module
@InstallIn(SingletonComponent::class)
abstract class OperatorPairingModule {

    @Binds
    abstract fun pairing(impl: FirestoreOperatorPairing): OperatorPairing
}
