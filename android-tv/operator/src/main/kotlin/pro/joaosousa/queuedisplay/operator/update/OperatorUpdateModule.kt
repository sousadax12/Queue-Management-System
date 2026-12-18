package pro.joaosousa.queuedisplay.operator.update

import android.content.Context
import android.os.Build
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import pro.joaosousa.queuedisplay.operator.BuildConfig
import pro.joaosousa.queuedisplay.update.UpdateConfig

/** What the shared updater (`:update`) needs to know about the operator app. Tests uninstall it and bind their own. */
@Module
@InstallIn(SingletonComponent::class)
object OperatorUpdateModule {

    /** The operator app's name in a release's files (`.github/workflows/operator-release.yml`). */
    const val ARTIFACT = "queue-operator"

    @Provides
    fun config(@ApplicationContext context: Context): UpdateConfig = UpdateConfig(
        artifact = ARTIFACT,
        feedUrl = BuildConfig.UPDATE_FEED_URL,
        versionCode = BuildConfig.VERSION_CODE.toLong(),
        versionName = BuildConfig.VERSION_NAME,
        sdkInt = Build.VERSION.SDK_INT,
        // The cache: Android may clear it, and then the APK is downloaded again.
        downloadDir = File(context.cacheDir, "updates"),
        allowCleartext = BuildConfig.DEBUG,
        // Someone holds the remote: on a box that can't install silently, they confirm the dialog.
        unattended = false,
    )
}
