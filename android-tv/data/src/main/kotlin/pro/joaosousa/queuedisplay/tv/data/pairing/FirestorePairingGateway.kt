package pro.joaosousa.queuedisplay.tv.data.pairing

import com.google.firebase.Timestamp
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import java.util.Date
import javax.inject.Inject
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import pro.joaosousa.queuedisplay.tv.data.firebase.snapshotFlow
import pro.joaosousa.queuedisplay.tv.data.mapping.Collections

class FirestorePairingGateway @Inject constructor(
    private val db: FirebaseFirestore,
) : PairingGateway {

    override suspend fun stampServerTime(uid: String): Long {
        val ref = db.document(Collections.device(uid))
        ref.update("lastSeenAt", FieldValue.serverTimestamp()).await()
        // The write is acknowledged, so the server has its value: read it from the server, not the cache.
        val stamp = ref.get(Source.SERVER).await().getTimestamp("lastSeenAt")
        return checkNotNull(stamp) { "devices/$uid has no lastSeenAt after the update" }.toDate().time
    }

    override suspend fun create(uid: String, code: String, expiresAtMillis: Long) {
        try {
            db.document(Collections.pairingCode(code)).set(
                mapOf(
                    "uid" to uid,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "expiresAt" to Timestamp(Date(expiresAtMillis)),
                ),
            ).await()
        } catch (e: FirebaseFirestoreException) {
            if (e.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) throw PairingCodeDeniedException(code, e)
            throw e
        }
    }

    override suspend fun delete(code: String) {
        db.document(Collections.pairingCode(code)).delete().await()
    }

    override fun claim(uid: String): Flow<BoxClaim?> =
        db.document(Collections.device(uid)).snapshotFlow().map { snapshot ->
            val data = snapshot.data ?: return@map null
            val siteId = (data["siteId"] as? String)?.takeIf { it.isNotEmpty() } ?: return@map null
            BoxClaim(orgId = (data["orgId"] as? String)?.takeIf { it.isNotEmpty() }, siteId = siteId)
        }
}
