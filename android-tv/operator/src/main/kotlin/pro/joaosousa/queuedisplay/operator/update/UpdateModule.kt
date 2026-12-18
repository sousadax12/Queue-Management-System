package pro.joaosousa.queuedisplay.operator.update

import android.content.Context
import android.os.Build
import android.os.SystemClock
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import pro.joaosousa.queuedisplay.operator.BuildConfig

/** The updater's seams. Tests uninstall this module and bind fakes. */
@Module
@InstallIn(SingletonComponent::class)
abstract class UpdateModule {

    @Binds
    abstract fun transport(impl: HttpUpdateTransport): UpdateTransport

    @Binds
    abstract fun installer(impl: PackageInstallerApkInstaller): ApkInstaller

    companion object {

        @Provides
        fun config(@ApplicationContext context: Context): UpdateConfig = UpdateConfig(
            feedUrl = BuildConfig.UPDATE_FEED_URL,
            versionCode = BuildConfig.VERSION_CODE.toLong(),
            versionName = BuildConfig.VERSION_NAME,
            sdkInt = Build.VERSION.SDK_INT,
            // The cache: Android may clear it, and then the APK is downloaded again.
            downloadDir = File(context.cacheDir, "updates"),
            allowCleartext = BuildConfig.DEBUG,
        )

        @Provides
        fun clock(): UpdateClock = UpdateClock { SystemClock.elapsedRealtime() }
    }
}
