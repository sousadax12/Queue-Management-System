package pro.joaosousa.queuedisplay.operator.pairing

import android.content.Context
import android.os.Build
import android.os.StatFs
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Inject
import kotlinx.coroutines.flow.Flow
import pro.joaosousa.queuedisplay.operator.BuildConfig
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingGateway
import pro.joaosousa.queuedisplay.tv.data.pairing.PairingSession
import pro.joaosousa.queuedisplay.tv.domain.model.DeviceInfo
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState

/**
 * Pairing as the operator app uses it: an anonymous box identity beside the email login, claimed
 * into a customer's account from a phone. Behind a seam so the session and the screens run in JVM tests.
 */
interface OperatorPairing {
    /** Shows a code until a phone pairs this box; see [PairingSession.run]. [renew] fires on OK once stalled. */
    fun run(renew: Flow<Unit>): Flow<PairingState>

    /** The claim on `devices/{uid}`, live: null while the box has no site. */
    fun claim(uid: String): Flow<BoxClaim?>
}

class FirestoreOperatorPairing @Inject constructor(
    private val session: PairingSession,
    private val gateway: PairingGateway,
    @ApplicationContext private val context: Context,
) : OperatorPairing {

    override fun run(renew: Flow<Unit>): Flow<PairingState> = session.run(info(), ::freeBytes, renew)

    override fun claim(uid: String): Flow<BoxClaim?> = gateway.claim(uid)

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
