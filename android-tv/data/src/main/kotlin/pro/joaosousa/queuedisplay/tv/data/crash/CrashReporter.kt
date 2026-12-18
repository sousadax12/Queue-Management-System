package pro.joaosousa.queuedisplay.tv.data.crash

import com.google.firebase.crashlytics.FirebaseCrashlytics
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Context for crash reports. The crashes themselves (and ANRs) are caught by the Crashlytics SDK,
 * which starts with the default `FirebaseApp` before `Application.onCreate`; no code here is needed
 * for that. Whether reports are sent is a build setting (`firebase_crashlytics_collection_enabled`
 * in the app manifests): release builds send them, debug builds don't.
 */
interface CrashReporter {

    /**
     * Whose reports these are: the Firebase Auth uid, which is the box's device id on the TV app and
     * the operator account on the operator app. Null after a sign-out. Never an email.
     */
    fun setUser(uid: String?)

    /** A breadcrumb, sent with the next report. */
    fun log(message: String)
}

/**
 * [CrashReporter] over Firebase Crashlytics. Crashlytics always belongs to the default
 * `FirebaseApp`, so reports go to the real project even when Auth and Firestore use the emulators.
 */
@Singleton
class FirebaseCrashReporter @Inject constructor() : CrashReporter {

    // Looked up on use: the class can then be built before (or without) a FirebaseApp.
    private val crashlytics: FirebaseCrashlytics get() = FirebaseCrashlytics.getInstance()

    override fun setUser(uid: String?) = crashlytics.setUserId(uid.orEmpty())

    override fun log(message: String) = crashlytics.log(message)
}
