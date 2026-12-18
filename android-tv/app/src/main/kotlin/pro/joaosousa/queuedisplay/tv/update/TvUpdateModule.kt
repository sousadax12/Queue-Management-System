package pro.joaosousa.queuedisplay.tv.update

import android.content.Context
import android.os.Build
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import pro.joaosousa.queuedisplay.tv.BuildConfig
import pro.joaosousa.queuedisplay.update.UpdateConfig

/** What the shared updater (`:update`) needs to know about the TV display app. Tests uninstall it and bind their own. */
@Module
@InstallIn(SingletonComponent::class)
object TvUpdateModule {

    /** The TV display app's name in a release's files (`.github/workflows/operator-release.yml`). */
    const val ARTIFACT = "queue-display-tv"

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
        // Nobody holds a remote at a display: it never shows Android's confirmation dialog.
        unattended = true,
    )
}
