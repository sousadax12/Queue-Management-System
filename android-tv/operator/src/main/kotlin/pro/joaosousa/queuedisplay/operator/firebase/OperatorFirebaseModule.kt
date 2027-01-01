package pro.joaosousa.queuedisplay.operator.firebase

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Qualifier
import javax.inject.Singleton
import pro.joaosousa.queuedisplay.operator.BuildConfig
import pro.joaosousa.queuedisplay.tv.data.crash.CrashReporter
import pro.joaosousa.queuedisplay.tv.data.firebase.FirebaseEndpoint

/**
 * The box's anonymous pairing identity: a `FirebaseApp` of its own, with its own `FirebaseAuth` and
 * `FirebaseFirestore`. The unqualified ones from `:data`'s `DataModule` are the email login's.
 */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class BoxIdentity

/** Which identity a Firestore read or write goes out as. */
enum class Identity {
    /** The operator's email login: `DataModule`'s `FirebaseApp`. */
    Login,

    /** The box a phone paired: its [BoxIdentity] app, which no email sign-in or sign-out touches. */
    Box,
}

/**
 * Which backend the operator talks to, and the box identity's Firebase. `:data`'s `DataModule` builds
 * the login's `FirebaseApp`, `FirebaseAuth` and `FirebaseFirestore` from the endpoint, as it does for the
 * TV app. With `-PfirebaseEmulatorHost=<host>` (debug only), both apps' Auth and Firestore go to the
 * local emulators under the contract seed's project `demo-qms` and never to the real project.
 *
 * The operator never rebinds what `DataModule` binds for the TV (design, Option B): its queue
 * repository (`operator/queues`) has a type of its own.
 */
@Module
@InstallIn(SingletonComponent::class)
object OperatorFirebaseModule {

    private const val BOX_APP_NAME = "box"
    private const val BOX_EMULATOR_APP_NAME = "box-emulator"

    @Provides
    fun firebaseEndpoint(): FirebaseEndpoint =
        FirebaseEndpoint(emulatorHost = BuildConfig.FIREBASE_EMULATOR_HOST.ifBlank { null })

    /**
     * The login app's options (same project and API key, so a user can move between the two), under a
     * name of its own, which gives it its own saved user and its own Firestore cache. An emulator build
     * uses another name, so it never loads a box user of the real project.
     */
    @Provides
    @Singleton
    @BoxIdentity
    fun boxApp(@ApplicationContext context: Context, login: FirebaseApp, endpoint: FirebaseEndpoint): FirebaseApp {
        val name = if (endpoint.emulatorHost == null) BOX_APP_NAME else BOX_EMULATOR_APP_NAME
        return FirebaseApp.getApps(context).firstOrNull { it.name == name }
            ?: FirebaseApp.initializeApp(context, login.options, name)
    }

    @Provides
    @Singleton
    @BoxIdentity
    fun boxAuth(
        @BoxIdentity app: FirebaseApp,
        endpoint: FirebaseEndpoint,
        login: FirebaseAuth,
        crashReporter: CrashReporter,
    ): FirebaseAuth = FirebaseAuth.getInstance(app).apply {
        endpoint.emulatorHost?.let { useEmulator(it, endpoint.authPort) }
        // Crash reports carry the operator's uid, else the box's. `DataModule` registered its login
        // listener (login uid or none) when `login` was built, so this one runs after it on every login
        // change: Auth calls listeners in the order they were added, one after another on the main thread.
        val reportUser = FirebaseAuth.AuthStateListener { crashReporter.setUser(login.currentUser?.uid ?: currentUser?.uid) }
        addAuthStateListener(reportUser)
        login.addAuthStateListener(reportUser)
    }

    @Provides
    @Singleton
    @BoxIdentity
    fun boxFirestore(@BoxIdentity app: FirebaseApp, endpoint: FirebaseEndpoint): FirebaseFirestore =
        FirebaseFirestore.getInstance(app).apply {
            endpoint.emulatorHost?.let { useEmulator(it, endpoint.firestorePort) }
        }
}
